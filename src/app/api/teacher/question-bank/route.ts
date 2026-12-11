import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { questionBankItemSchema } from "@/lib/validations/schemas";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const subjectId = searchParams.get("subjectId");
    const gradeId = searchParams.get("gradeId");
    const folderId = searchParams.get("folderId");
    const difficulty = searchParams.get("difficulty");
    const questionType = searchParams.get("questionType");
    const favorite = searchParams.get("favorite");
    const search = searchParams.get("q")?.trim();

    const supabase = await createSupabaseServerClient();
    let query = supabase
      .from("question_bank_items")
      .select(
        "*, subject:subjects(id, name), grade:grades(id, name), folder:question_folders(id, name, color)"
      )
      .eq("school_id", user.schoolId)
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false });

    if (subjectId && subjectId !== "all") query = query.eq("subject_id", subjectId);
    if (gradeId && gradeId !== "all") query = query.eq("grade_id", gradeId);
    if (folderId && folderId !== "all") query = query.eq("folder_id", folderId);
    if (difficulty && difficulty !== "all") query = query.eq("difficulty", difficulty);
    if (questionType && questionType !== "all") query = query.eq("question_type", questionType);
    if (favorite === "true") query = query.eq("is_favorite", true);
    if (search) query = query.ilike("prompt_text", `%${search}%`);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ items: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = questionBankItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu câu hỏi không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: item, error } = await supabase
      .from("question_bank_items")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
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
      .select("*")
      .single();

    if (error || !item) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể tạo câu hỏi" },
        { status: 400 }
      );
    }

    await supabase.from("question_bank_revisions").insert({
      school_id: user.schoolId,
      question_bank_item_id: item.id,
      editor_id: user.id,
      revision_number: 1,
      change_summary: parsed.data.changeSummary || "Tạo phiên bản đầu tiên",
      snapshot: item,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
