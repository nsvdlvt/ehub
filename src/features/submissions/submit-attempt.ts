import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function finalizeAndGradeAttempt(params: {
  attemptId: string;
  schoolId: string;
  submissionMode: "submitted" | "auto_submitted";
  studentNote?: string | null;
}) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("finalize_and_grade_my_attempt", {
    p_attempt_id: params.attemptId,
    p_submission_mode: params.submissionMode,
    p_student_note: params.studentNote ?? null,
  });
  if (error || !data) {
    throw new Error(error?.message ?? "Không thể nộp bài làm");
  }
  const res = data as {
    attempt_id: string;
    already_submitted: boolean;
    status: string;
  };
  return {
    attempt: {
      id: res.attempt_id,
      status: res.status,
    },
    alreadySubmitted: Boolean(res.already_submitted),
  };
}
