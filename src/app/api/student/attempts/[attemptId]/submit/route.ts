import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const autoSubmit = Boolean(body.autoSubmit);
    const studentNote =
      typeof body.studentNote === "string" ? body.studentNote.trim().slice(0, 3000) : undefined;

    const supabase = await createSupabaseServerClient();
    const { data: attempt } = await supabase
      .from("exam_attempts")
      .select("id, assignment_id, expires_at")
      .eq("id", attemptId)
      .eq("student_id", user.id)
      .eq("school_id", user.schoolId)
      .maybeSingle();

    if (!attempt) {
      return NextResponse.json({ error: "Không tìm thấy lượt làm bài" }, { status: 404 });
    }

    if (new Date(attempt.expires_at).getTime() > Date.now()) {
      const { data: assign } = await supabase
        .from("assignments")
        .select("is_timed, allow_early_submit")
        .eq("id", attempt.assignment_id)
        .maybeSingle();

      if (
        assign?.is_timed &&
        assign.allow_early_submit === false &&
        new Date(attempt.expires_at).getTime() > Date.now()
      ) {
        return NextResponse.json(
          { error: "Bài tập này không cho phép nộp sớm trước khi hết giờ." },
          { status: 400 }
        );
      }
    }

    const result = await finalizeAndGradeAttempt({
      attemptId,
      schoolId: user.schoolId,
      submissionMode: autoSubmit ? "auto_submitted" : "submitted",
      studentNote,
    });

    return NextResponse.json({
      success: true,
      attemptId: result.attempt.id,
      status: result.attempt.status,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Nộp bài thất bại" },
      { status: 500 }
    );
  }
}
