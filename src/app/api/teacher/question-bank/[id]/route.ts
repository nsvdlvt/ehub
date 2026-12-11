import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { questionBankItemSchema } from "@/lib/validations/schemas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: item, error } = await supabase
      .from("question_bank_items")
      .select(
        "*, subject:subjects(id, name), grade:grades(id, name), folder:question_folders(id, name, color)"
      )
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .maybeSingle();

    if (error || !item) {
      return NextResponse.json({ error: "Không tìm thấy câu hỏi" }, { status: 404 });
    }

    const { data: revisions } = await supabase
      .from("question_bank_revisions")
      .select("id, revision_number, change_summary, snapshot, created_at, editor:profiles(full_name)")
      .eq("question_bank_item_id", id)
      .order("revision_number", { ascending: false });

    return NextResponse.json({ item, revisions: revisions ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const supabase = await createSupabaseServerClient();

    const { data: existing } = await supabase
      .from("question_bank_items")
      .select("*")
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy câu hỏi" }, { status: 404 });
    }
    if (existing.owner_id !== user.id && !isSchoolAdmin(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Fast path for favorite toggle or folder move
    if (
      typeof body.is_favorite === "boolean" &&
      Object.keys(body).length === 1
    ) {
      const { data: updated, error } = await supabase
        .from("question_bank_items")
        .update({ is_favorite: body.is_favorite })
        .eq("id", id)
        .select("*")
        .single();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ item: updated });
    }

    const parsed = questionBankItemSchema.safeParse({
      folderId: body.folderId !== undefined ? body.folderId : existing.folder_id,
      subjectId: body.subjectId !== undefined ? body.subjectId : existing.subject_id,
      gradeId: body.gradeId !== undefined ? body.gradeId : existing.grade_id,
      chapter: body.chapter !== undefined ? body.chapter : existing.chapter,
      topic: body.topic !== undefined ? body.topic : existing.topic,
      question_type: body.question_type ?? existing.question_type,
      prompt_json: body.prompt_json ?? existing.prompt_json,
      prompt_text: body.prompt_text ?? existing.prompt_text,
      options_json: body.options_json ?? existing.options_json,
      answer_key: body.answer_key ?? existing.answer_key,
      explanation_json:
        body.explanation_json !== undefined
          ? body.explanation_json
          : existing.explanation_json,
      media_json: body.media_json ?? existing.media_json,
      points: body.points ?? existing.points,
      difficulty: body.difficulty ?? existing.difficulty,
      tags: body.tags ?? existing.tags,
      is_favorite:
        typeof body.is_favorite === "boolean"
          ? body.is_favorite
          : existing.is_favorite,
      changeSummary: body.changeSummary,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Cập nhật câu hỏi không hợp lệ" },
        { status: 400 }
      );
    }

    const { data: updated, error } = await supabase
      .from("question_bank_items")
      .update({
        folder_id: parsed.data.folderId || null,
        subject_id: parsed.data.subjectId || null,
        grade_id: parsed.data.gradeId || null,
        chapter: parsed.data.chapter || null,
        topic: parsed.data.topic || null,
        question_type: parsed.data.question_type,
        prompt_json: parsed.data.prompt_json,
        prompt_text: parsed.data.prompt_text,
        options_json: parsed.data.options_json,
        answer_key: parsed.data.answer_key,
        explanation_json: parsed.data.explanation_json ?? null,
        media_json: parsed.data.media_json,
        points: parsed.data.points,
        difficulty: parsed.data.difficulty,
        tags: parsed.data.tags,
        is_favorite: parsed.data.is_favorite,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể cập nhật câu hỏi" },
        { status: 400 }
      );
    }

    const { data: latestRev } = await supabase
      .from("question_bank_revisions")
      .select("revision_number")
      .eq("question_bank_item_id", id)
      .order("revision_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    await supabase.from("question_bank_revisions").insert({
      school_id: user.schoolId,
      question_bank_item_id: id,
      editor_id: user.id,
      revision_number: (latestRev?.revision_number ?? 0) + 1,
      change_summary: parsed.data.changeSummary || "Đã cập nhật nội dung câu hỏi",
      snapshot: updated,
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("question_bank_items")
      .delete()
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .eq("owner_id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
