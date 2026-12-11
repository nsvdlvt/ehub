import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { resolveClassByParam } from "@/lib/classes/context";
import {
  assertTeacherClassPermission,
  createEmptyDraft,
  listDraftsForClass,
  loadDraftForClass,
  normalizeImportSettings,
  replaceDraftQuestionsAndReadingGroups,
  saveExtractionOutputToDraft,
} from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { EHubDocumentImportProvider } from "@/features/imports/ocr-provider";
import type {
  AssignmentDraftFileItem,
  CreationMode,
  DifficultyLevel,
  QuestionType,
  RichTextDoc,
} from "@/types/database";

const PARSE_MIME_TO_EXT: Record<
  string,
  "pdf" | "docx" | "doc" | "txt" | "png" | "jpg" | "jpeg"
> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "image/png": "png",
  "image/jpeg": "jpg",
};

const PARSABLE_EXTS = new Set(["pdf", "docx", "doc", "txt", "png", "jpg", "jpeg"]);
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: classParam } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }
    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const authCheck = await assertTeacherClassPermission(user, cls.id);
    if (!authCheck.ok) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const drafts = await listDraftsForClass(user, cls.id);
    return NextResponse.json({ drafts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: classParam } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }
    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const authCheck = await assertTeacherClassPermission(user, cls.id);
    if (!authCheck.ok) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const contentType = request.headers.get("content-type") ?? "";

    // Mode 1 direct upload + extract multipart flow
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      const settingsRaw = formData.get("importSettings") as string | null;
      const titleInput = (formData.get("title") as string | null) ?? "";

      if (!file) {
        return NextResponse.json({ error: "Vui lòng chọn file đề thi để import." }, { status: 400 });
      }
      if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "Dung lượng tệp vượt quá giới hạn tối đa 50MB." },
          { status: 400 }
        );
      }

      const mappedExt = PARSE_MIME_TO_EXT[file.type];
      const extFromName = (file.name.split(".").pop() ?? "").toLowerCase();
      const resolvedExt = (mappedExt ?? extFromName) as
        | "pdf"
        | "docx"
        | "doc"
        | "txt"
        | "png"
        | "jpg"
        | "jpeg";

      if (!PARSABLE_EXTS.has(resolvedExt)) {
        return NextResponse.json(
          { error: "Chế độ Import hỗ trợ DOCX, DOC, PDF, TXT, PNG, JPG, JPEG." },
          { status: 400 }
        );
      }

      let parsedSettings = normalizeImportSettings({});
      if (settingsRaw) {
        try {
          parsedSettings = normalizeImportSettings(JSON.parse(settingsRaw));
        } catch {
          parsedSettings = normalizeImportSettings({});
        }
      }

      const resolvedMime =
        mappedExt
          ? file.type
          : Object.entries(PARSE_MIME_TO_EXT).find(([, v]) => v === resolvedExt)?.[0] ??
            "application/octet-stream";

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${user.schoolId}/${cls.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const supabase = await createSupabaseServerClient();
      const { error: uploadErr } = await supabase.storage
        .from("assignment-files")
        .upload(storagePath, buffer, {
          contentType: resolvedMime,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json({ error: uploadErr.message }, { status: 400 });
      }

      const urlClient =
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
          ? createSupabaseAdminClient()
          : supabase;
      const { data: signed } = await urlClient.storage
        .from("assignment-files")
        .createSignedUrl(storagePath, 60 * 60 * 6);

      const sourceFileItem: AssignmentDraftFileItem = {
        id: crypto.randomUUID(),
        storageBucket: "assignment-files",
        storagePath,
        fileName: file.name,
        mimeType: resolvedMime,
        fileSize: file.size,
        signedUrl: signed?.signedUrl ?? null,
        fileRole: "import_source",
      };

      const defaultTitle =
        titleInput.trim() || file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");

      const created = await createEmptyDraft({
        user,
        classId: cls.id,
        creationMode: "interactive_import",
        title: defaultTitle,
        sourceFile: sourceFileItem,
        importSettings: parsedSettings,
      });

      if ("error" in created) {
        return NextResponse.json({ error: created.error }, { status: 400 });
      }

      let templateContext: {
        id: string;
        name: string;
        configuration: Record<string, unknown>;
      } | null = null;
      if (parsedSettings.extractionMethod === "template" && parsedSettings.templateId) {
        const { data: tpl } = await supabase
          .from("extraction_templates")
          .select("id, name, configuration")
          .eq("id", parsedSettings.templateId)
          .eq("owner_id", user.id)
          .maybeSingle();
        if (tpl) {
          templateContext = {
            id: tpl.id,
            name: tpl.name,
            configuration: (tpl.configuration ?? {}) as Record<string, unknown>,
          };
        }
      }

      const provider = new EHubDocumentImportProvider();
      const result = await provider.processStructured(
        buffer,
        resolvedExt,
        file.name,
        parsedSettings,
        templateContext
      );

      const saved = await saveExtractionOutputToDraft({
        schoolId: user.schoolId,
        draftId: created.id,
        sourceFile: sourceFileItem,
        extraction: result.extraction,
        importSettings: parsedSettings,
        notice: result.notice,
        providerName: result.providerName,
      });

      if ("error" in saved) {
        return NextResponse.json({ error: saved.error }, { status: 400 });
      }

      const hydrated = await loadDraftForClass(user, cls.id, created.id);
      return NextResponse.json(
        {
          draftId: created.id,
          draft: hydrated,
          notice: result.notice,
          ocrSucceeded: result.ocrSucceeded,
          totalPages: result.totalPages ?? null,
        },
        { status: 201 }
      );
    }

    // Standard JSON creation for interactive_manual, interactive_import, original_document
    const body = (await request.json()) as {
      creationMode?: CreationMode;
      title?: string;
      description?: string;
      instructions?: string;
      sourceExamId?: string;
      questions?: Array<{
        readingGroupId?: string | null;
        questionType: QuestionType;
        promptJson: RichTextDoc;
        promptText: string;
        points: number;
        options: Array<{
          label: string;
          contentJson: RichTextDoc;
          contentText: string;
          isCorrect: boolean;
        }>;
        explanationJson?: RichTextDoc | null;
        teacherNotes?: string | null;
      }>;
      filesJson?: AssignmentDraftFileItem[];
      solutionFile?: AssignmentDraftFileItem | null;
      configJson?: Record<string, unknown>;
    };

    const creationMode = body.creationMode ?? "interactive_manual";
    if (
      creationMode !== "interactive_import" &&
      creationMode !== "interactive_manual" &&
      creationMode !== "original_document"
    ) {
      return NextResponse.json({ error: "Chế độ tạo bài không hợp lệ." }, { status: 400 });
    }

    const created = await createEmptyDraft({
      user,
      classId: cls.id,
      creationMode,
      title: body.title ?? "",
      description: body.description ?? null,
      instructions: body.instructions ?? null,
      filesJson: body.filesJson ?? [],
      solutionFile: body.solutionFile ?? null,
      configJson: body.configJson,
    });

    if ("error" in created) {
      return NextResponse.json({ error: created.error }, { status: 400 });
    }

    // Optionally seed questions from sourceExamId or inline questions payload
    if (body.sourceExamId) {
      const supabase = await createSupabaseServerClient();
      const { data: exam } = await supabase
        .from("exams")
        .select("id, title, description, instructions, current_version_id")
        .eq("id", body.sourceExamId)
        .eq("school_id", user.schoolId)
        .maybeSingle();

      if (exam?.current_version_id) {
        const [{ data: rgRows }, { data: qRows }] = await Promise.all([
          supabase
            .from("reading_groups")
            .select("*")
            .eq("exam_version_id", exam.current_version_id)
            .order("order_index", { ascending: true }),
          supabase
            .from("questions")
            .select("*, question_options(*)")
            .eq("exam_version_id", exam.current_version_id)
            .order("order_index", { ascending: true }),
        ]);

        if (qRows && qRows.length > 0) {
          await supabase
            .from("assignment_drafts")
            .update({
              title: body.title?.trim() || exam.title,
              description: exam.description ?? null,
              instructions: exam.instructions ?? null,
            })
            .eq("id", created.id);

          await replaceDraftQuestionsAndReadingGroups({
            schoolId: user.schoolId,
            draftId: created.id,
            readingGroups: (rgRows ?? []).map((rg, idx) => ({
              id: rg.id,
              title: rg.title,
              instructions: rg.instructions,
              passageType: rg.passage_type,
              passageContent: rg.passage_content,
              passageText: rg.passage_text,
              passageMedia: rg.passage_media,
              orderIndex: idx,
              sourcePage: rg.source_page,
            })),
            questions: qRows.map((q, idx) => {
              const opts = Array.isArray(q.question_options)
                ? (q.question_options as Array<{
                    label: string;
                    content_json: RichTextDoc;
                    content_text: string;
                    match_target: string | null;
                    is_correct: boolean;
                    order_index: number;
                  }>).sort((a, b) => a.order_index - b.order_index)
                : [];
              return {
                readingGroupId: q.reading_group_id ?? null,
                questionType: q.question_type as QuestionType,
                orderIndex: idx,
                promptJson: (q.prompt_json as RichTextDoc) ?? { type: "doc", content: [] },
                promptText: q.prompt_text ?? "",
                points: Number(q.points ?? 1),
                difficulty: (q.difficulty as DifficultyLevel) ?? "medium",
                options: opts.map((o) => ({
                  label: o.label,
                  contentJson: o.content_json,
                  contentText: o.content_text,
                  matchTarget: o.match_target,
                  isCorrect: Boolean(o.is_correct),
                })),
                answerKey: (q.answer_key as Record<string, unknown>) ?? {},
                explanationJson: (q.explanation_json as RichTextDoc | null) ?? null,
              };
            }),
          });
        }
      }
    } else if (body.questions && body.questions.length > 0) {
      await replaceDraftQuestionsAndReadingGroups({
        schoolId: user.schoolId,
        draftId: created.id,
        readingGroups: [],
        questions: body.questions,
      });
    }

    const hydrated = await loadDraftForClass(user, cls.id, created.id);
    return NextResponse.json({ draftId: created.id, draft: hydrated }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
