import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canManageExam, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    if (!(await canManageExam(user, id))) {
      return NextResponse.json({ error: "Không có quyền truy cập đề thi" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: sourceExam } = await supabase
      .from("exams")
      .select("*")
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .single();

    if (!sourceExam) {
      return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    }

    const { data: newExam, error: examErr } = await supabase
      .from("exams")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
        subject_id: sourceExam.subject_id,
        grade_id: sourceExam.grade_id,
        title: `${sourceExam.title} (Bản sao)`,
        description: sourceExam.description,
        instructions: sourceExam.instructions,
        status: "draft",
        default_duration_minutes: sourceExam.default_duration_minutes,
        total_points: sourceExam.total_points,
        question_bank_tags: sourceExam.question_bank_tags ?? [],
      })
      .select("*")
      .single();

    if (examErr || !newExam) {
      return NextResponse.json(
        { error: examErr?.message ?? "Không thể nhân bản đề thi" },
        { status: 400 }
      );
    }

    const { data: newVer } = await supabase
      .from("exam_versions")
      .insert({
        school_id: user.schoolId,
        exam_id: newExam.id,
        version_number: 1,
        title: newExam.title,
        instructions: newExam.instructions,
        total_points: sourceExam.total_points,
        is_locked: false,
        created_by: user.id,
      })
      .select("id")
      .single();

    if (newVer && sourceExam.current_version_id) {
      const { data: srcQuestions } = await supabase
        .from("questions")
        .select("*, question_options(*)")
        .eq("exam_version_id", sourceExam.current_version_id)
        .order("order_index");

      for (const q of srcQuestions ?? []) {
        const { data: clonedQ } = await supabase
          .from("questions")
          .insert({
            school_id: user.schoolId,
            exam_id: newExam.id,
            exam_version_id: newVer.id,
            question_type: q.question_type,
            order_index: q.order_index,
            prompt_json: q.prompt_json,
            prompt_text: q.prompt_text,
            answer_key: q.answer_key,
            explanation_json: q.explanation_json,
            points: q.points,
            difficulty: q.difficulty,
            tags: q.tags,
            metadata: q.metadata,
          })
          .select("id")
          .single();

        if (clonedQ && Array.isArray(q.question_options) && q.question_options.length > 0) {
          await supabase.from("question_options").insert(
            q.question_options.map((opt: Record<string, unknown>) => ({
              school_id: user.schoolId!,
              question_id: clonedQ.id,
              label: opt.label,
              content_json: opt.content_json,
              content_text: opt.content_text,
              match_target: opt.match_target,
              is_correct: opt.is_correct,
              order_index: opt.order_index,
            }))
          );
        }
      }

      await supabase
        .from("exams")
        .update({ current_version_id: newVer.id })
        .eq("id", newExam.id);
    }

    return NextResponse.json({ exam: newExam }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
