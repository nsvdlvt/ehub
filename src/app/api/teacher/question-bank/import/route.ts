import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EHubDocumentImportProvider } from "@/features/imports/ocr-provider";

const ALLOWED_EXT = new Set(["pdf", "docx", "png", "jpg", "jpeg"]);

function makeDoc(text = "") {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  };
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const formData = await request.formData();
    const action = (formData.get("action") as string | null) ?? "parse";

    if (action === "commit") {
      const rawQuestions = formData.get("questions") as string | null;
      const subjectId = (formData.get("subjectId") as string | null) || null;
      const gradeId = (formData.get("gradeId") as string | null) || null;
      const folderId = (formData.get("folderId") as string | null) || null;
      const chapter = (formData.get("chapter") as string | null) || null;
      const topic = (formData.get("topic") as string | null) || null;

      if (!rawQuestions) {
        return NextResponse.json({ error: "Không có câu hỏi nào để nhập" }, { status: 400 });
      }

      const parsedList = JSON.parse(rawQuestions) as Array<{
        question_type: string;
        prompt_text: string;
        explanation_json?: Record<string, unknown> | null;
        points?: number;
        difficulty?: string;
        options?: Array<{ label: string; content_text: string; is_correct: boolean }>;
      }>;

      const supabase = await createSupabaseServerClient();
      const inserted: string[] = [];

      for (const q of parsedList) {
        if (!q.prompt_text?.trim()) continue;
        const { data: item } = await supabase
          .from("question_bank_items")
          .insert({
            school_id: user.schoolId,
            owner_id: user.id,
            folder_id: folderId && folderId !== "none" ? folderId : null,
            subject_id: subjectId && subjectId !== "none" ? subjectId : null,
            grade_id: gradeId && gradeId !== "none" ? gradeId : null,
            chapter,
            topic,
            question_type: q.question_type || "single_choice",
            prompt_json: makeDoc(q.prompt_text.trim()),
            prompt_text: q.prompt_text.trim(),
            explanation_json: q.explanation_json ?? null,
            options_json: (q.options ?? []).map((opt, idx) => ({
              label: opt.label || String.fromCharCode(65 + idx),
              content_json: makeDoc(opt.content_text ?? ""),
              content_text: opt.content_text ?? "",
              match_target: null,
              is_correct: Boolean(opt.is_correct),
              order_index: idx,
            })),
            answer_key: {},
            points: Number(q.points ?? 1),
            difficulty: q.difficulty || "medium",
            tags: ["imported"],
          })
          .select("*")
          .single();

        if (item) {
          inserted.push(item.id);
          await supabase.from("question_bank_revisions").insert({
            school_id: user.schoolId,
            question_bank_item_id: item.id,
            editor_id: user.id,
            revision_number: 1,
            change_summary: "Đã nhập vào Ngân hàng câu hỏi",
            snapshot: item,
          });
        }
      }

      return NextResponse.json({ importedCount: inserted.length, ids: inserted }, { status: 201 });
    }

    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Chưa tải tệp nào lên" }, { status: 400 });
    }

    const ext = (file.name.split(".").pop() ?? "").toLowerCase() as
      | "pdf"
      | "docx"
      | "png"
      | "jpg"
      | "jpeg";

    if (!ALLOWED_EXT.has(ext)) {
      return NextResponse.json(
        { error: "Định dạng không được hỗ trợ. Chỉ chấp nhận: PDF, DOCX, PNG, JPG, JPEG." },
        { status: 400 }
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${user.schoolId}/${user.id}/qb-${Date.now()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const supabase = await createSupabaseServerClient();
    const { error: uploadErr } = await supabase.storage
      .from("exam-imports")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    const provider = new EHubDocumentImportProvider();
    const parsed = await provider.process(buffer, ext, file.name);
    const { data: signed } = await supabase.storage
      .from("exam-imports")
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json({
      fileName: file.name,
      signedUrl: signed?.signedUrl ?? null,
      ocrSucceeded: parsed.ocrSucceeded,
      notice: parsed.notice,
      rawText: parsed.rawText,
      questions: parsed.questions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Nhập câu hỏi thất bại" },
      { status: 500 }
    );
  }
}
