import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { resolveClassByParam } from "@/lib/classes/context";
import {
  assertTeacherClassPermission,
  loadDraftForClass,
  normalizeDraftConfig,
  normalizeDraftExtensions,
  normalizeImportSettings,
  replaceDraftQuestionsAndReadingGroups,
} from "@/lib/classes/draft-persistence";
import { hashAssignmentPassword } from "@/lib/security/assignment-password";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AssignmentDraftFileItem,
  DifficultyLevel,
  PassageType,
  QuestionType,
  RichTextDoc,
} from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; draftId: string }> }
) {
  try {
    const { id: classParam, draftId } = await context.params;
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

    const draft = await loadDraftForClass(user, cls.id, draftId);
    if (!draft) {
      return NextResponse.json({ error: "Không tìm thấy bản nháp." }, { status: 404 });
    }

    return NextResponse.json({ draft });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; draftId: string }> }
) {
  try {
    const { id: classParam, draftId } = await context.params;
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

    const existing = await loadDraftForClass(user, cls.id, draftId, { includeSecrets: true });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy bản nháp." }, { status: 404 });
    }

    const body = (await request.json()) as {
      title?: string;
      description?: string | null;
      instructions?: string | null;
      sourceFile?: AssignmentDraftFileItem | null;
      filesJson?: AssignmentDraftFileItem[];
      solutionFile?: AssignmentDraftFileItem | null;
      extensionsJson?: Record<string, unknown>;
      importSettings?: Record<string, unknown>;
      extractionMeta?: Record<string, unknown>;
      configJson?: Record<string, unknown> & { passwordPlain?: string };
      readingGroups?: Array<{
        id: string;
        title: string;
        instructions?: string | null;
        passageType: PassageType;
        passageContent: RichTextDoc;
        passageText: string;
        passageMedia?: Array<Record<string, unknown>>;
        orderIndex: number;
        sourcePage?: number | null;
      }>;
      questions?: Array<{
        id?: string;
        originalQuestionNumber?: number | null;
        blankReference?: string | null;
        readingGroupId?: string | null;
        questionType: QuestionType;
        orderIndex?: number;
        promptJson: RichTextDoc;
        promptText: string;
        points: number;
        difficulty?: DifficultyLevel;
        options: Array<{
          label: string;
          contentJson: RichTextDoc;
          contentText: string;
          matchTarget?: string | null;
          isCorrect: boolean;
        }>;
        answerKey?: Record<string, unknown>;
        detectedAnswerSource?: string | null;
        explanationJson?: RichTextDoc | null;
        explanationMedia?: Array<Record<string, unknown>>;
        explanationSource?: string | null;
        explanationConfidence?: string | null;
        teacherNotes?: string | null;
        sourceFile?: string | null;
        sourcePage?: number | null;
        rawOcrText?: string | null;
        extractionStatus?: "auto_extracted" | "needs_review" | "confirmed";
        extractionConfidence?: "high" | "medium" | "low";
        metadata?: Record<string, unknown>;
      }>;
    };

    const supabase = await createSupabaseServerClient();
    const updatePayload: Record<string, unknown> = {};
    if (body.title !== undefined) updatePayload.title = body.title;
    if (body.description !== undefined) updatePayload.description = body.description;
    if (body.instructions !== undefined) updatePayload.instructions = body.instructions;
    if (body.sourceFile !== undefined) updatePayload.source_file = body.sourceFile;
    if (body.filesJson !== undefined) updatePayload.files_json = body.filesJson;
    if (body.solutionFile !== undefined) updatePayload.solution_file = body.solutionFile;
    if (body.importSettings !== undefined) {
      updatePayload.import_settings = normalizeImportSettings({
        ...existing.importSettings,
        ...body.importSettings,
      });
    }
    if (body.extractionMeta !== undefined) {
      updatePayload.extraction_meta = {
        ...existing.extractionMeta,
        ...body.extractionMeta,
      };
    }
    if (body.extensionsJson !== undefined) {
      updatePayload.extensions_json = normalizeDraftExtensions({
        ...existing.extensionsJson,
        ...body.extensionsJson,
      });
    }
    if (body.configJson !== undefined) {
      const { passwordPlain, ...restConfig } = body.configJson;
      const merged = normalizeDraftConfig({
        ...existing.configJson,
        ...restConfig,
      });
      if (merged.passwordEnabled) {
        if (typeof passwordPlain === "string" && passwordPlain.trim().length > 0) {
          merged.passwordHash = hashAssignmentPassword(passwordPlain.trim());
          merged.passwordSet = true;
        } else {
          merged.passwordHash = existing.configJson.passwordHash;
          merged.passwordSet = Boolean(merged.passwordHash);
        }
      } else {
        merged.passwordHash = null;
        merged.passwordSet = false;
      }
      updatePayload.config_json = merged;
    }

    if (Object.keys(updatePayload).length > 0) {
      const { error: updErr } = await supabase
        .from("assignment_drafts")
        .update(updatePayload)
        .eq("id", draftId)
        .eq("school_id", user.schoolId);

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 400 });
      }
    }

    if (body.questions !== undefined || body.readingGroups !== undefined) {
      const rgInput =
        body.readingGroups ??
        existing.readingGroups.map((rg) => ({
          id: rg.id,
          title: rg.title,
          instructions: rg.instructions,
          passageType: rg.passageType,
          passageContent: rg.passageContent,
          passageText: rg.passageText,
          passageMedia: rg.passageMedia,
          orderIndex: rg.orderIndex,
          sourcePage: rg.sourcePage,
        }));

      const qInput = body.questions ?? existing.questions;
      const syncRes = await replaceDraftQuestionsAndReadingGroups({
        schoolId: user.schoolId,
        draftId,
        readingGroups: rgInput,
        questions: qInput,
      });

      if ("error" in syncRes) {
        return NextResponse.json({ error: syncRes.error }, { status: 400 });
      }
    }

    const updated = await loadDraftForClass(user, cls.id, draftId);
    return NextResponse.json({ draft: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; draftId: string }> }
) {
  try {
    const { id: classParam, draftId } = await context.params;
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

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("assignment_drafts")
      .delete()
      .eq("id", draftId)
      .eq("class_id", cls.id)
      .eq("school_id", user.schoolId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
