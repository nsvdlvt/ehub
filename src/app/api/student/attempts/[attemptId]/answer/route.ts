import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { saveAnswerSchema } from "@/lib/validations/schemas";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";

export async function PUT(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = saveAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu câu trả lời không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: attempt } = await supabase
      .from("exam_attempts")
      .select("id, status, expires_at")
      .eq("id", attemptId)
      .eq("student_id", user.id)
      .eq("school_id", user.schoolId)
      .single();

    if (!attempt) {
      return NextResponse.json({ error: "Không tìm thấy lượt làm bài" }, { status: 404 });
    }

    if (attempt.status !== "in_progress") {
      return NextResponse.json({ expired: true, error: "Lượt làm bài đã được nộp" }, { status: 409 });
    }

    if (new Date(attempt.expires_at).getTime() <= Date.now()) {
      await finalizeAndGradeAttempt({
        attemptId,
        schoolId: user.schoolId,
        submissionMode: "auto_submitted",
      });
      return NextResponse.json({ expired: true, error: "Đã hết thời gian làm bài" }, { status: 409 });
    }

    const { error: upsertErr } = await supabase.from("student_answers").upsert(
      {
        school_id: user.schoolId,
        attempt_id: attemptId,
        question_id: parsed.data.questionId,
        answer_data: parsed.data.answerData,
        is_flagged: Boolean(parsed.data.isFlagged),
      },
      { onConflict: "attempt_id,question_id" }
    );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 400 });
    }

    await supabase
      .from("exam_attempts")
      .update({ last_saved_at: new Date().toISOString() })
      .eq("id", attemptId);

    return NextResponse.json({ saved: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
