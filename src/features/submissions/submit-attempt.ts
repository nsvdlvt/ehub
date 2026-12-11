import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  gradeSingleQuestion,
  type GradableQuestion,
} from "@/features/grading/auto-grader";
import { computeOfficialScore, type ScoringMethod } from "@/features/grading/exam-policies";
import type { StudentAnswerPayload } from "@/types/database";

export async function finalizeAndGradeAttempt(params: {
  attemptId: string;
  schoolId: string;
  submissionMode: "submitted" | "auto_submitted";
  studentNote?: string | null;
}) {
  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );

  if (!hasServiceKey) {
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
      total_score: number;
      max_score: number;
    };
    return {
      attempt: {
        id: res.attempt_id,
        status: res.status,
        total_score: res.total_score,
        max_score: res.max_score,
      },
      alreadySubmitted: Boolean(res.already_submitted),
    };
  }

  const admin = createSupabaseAdminClient();

  const { data: attempt } = await admin
    .from("exam_attempts")
    .select("*")
    .eq("id", params.attemptId)
    .eq("school_id", params.schoolId)
    .single();

  if (!attempt) {
    throw new Error("Không tìm thấy lượt làm bài");
  }

  // Prevent duplicate submission
  if (attempt.status !== "in_progress") {
    return { attempt, alreadySubmitted: true };
  }

  const [{ data: assignment }, { count: submittedFilesCount }] = await Promise.all([
    admin
      .from("assignments")
      .select("id, assignment_mode, title, teacher_id, class_id, scoring_method")
      .eq("id", attempt.assignment_id)
      .maybeSingle(),
    admin
      .from("submission_files")
      .select("id", { count: "exact", head: true })
      .eq("attempt_id", attempt.id),
  ]);

  let questions: Array<{
    id: string;
    question_type: GradableQuestion["question_type"];
    points: number;
    answer_key: Record<string, unknown> | null;
    question_options: GradableQuestion["options"];
  }> = [];

  if (attempt.exam_version_id) {
    const { data: qRows } = await admin
      .from("questions")
      .select(
        "id, question_type, points, answer_key, question_options(id, is_correct, match_target, order_index)"
      )
      .eq("exam_version_id", attempt.exam_version_id)
      .eq("school_id", params.schoolId)
      .order("order_index");
    questions = (qRows ?? []) as typeof questions;
  }

  const { data: savedAnswers } = await admin
    .from("student_answers")
    .select("*")
    .eq("attempt_id", attempt.id)
    .eq("school_id", params.schoolId);

  const answerMap = new Map(
    (savedAnswers ?? []).map((a) => [a.question_id as string, a])
  );

  let autoScore = 0;
  let maxScore = Number(attempt.max_score ?? 0) || 10;
  let hasManualQuestions =
    assignment?.assignment_mode === "original_document" ||
    (submittedFilesCount ?? 0) > 0 ||
    questions.length === 0;
  const nowIso = new Date().toISOString();

  if (questions.length > 0) {
    maxScore = 0;
    for (const rawQ of questions) {
      const gradable: GradableQuestion = {
        id: rawQ.id,
        question_type: rawQ.question_type,
        points: Number(rawQ.points ?? 0),
        answer_key: (rawQ.answer_key ?? {}) as Record<string, unknown>,
        options: Array.isArray(rawQ.question_options) ? rawQ.question_options : [],
      };

      maxScore += gradable.points;
      const existingAnswer = answerMap.get(rawQ.id);
      const outcome = gradeSingleQuestion(
        gradable,
        (existingAnswer?.answer_data ?? {}) as StudentAnswerPayload
      );

      if (outcome.requiresManualGrading) {
        hasManualQuestions = true;
      } else {
        autoScore += outcome.pointsAwarded ?? 0;
      }

      await admin.from("student_answers").upsert(
        {
          school_id: params.schoolId,
          attempt_id: attempt.id,
          question_id: rawQ.id,
          answer_data: existingAnswer?.answer_data ?? {},
          is_flagged: existingAnswer?.is_flagged ?? false,
          is_correct: outcome.isCorrect,
          points_awarded: outcome.pointsAwarded,
          max_points: outcome.maxPoints,
          graded_at: outcome.requiresManualGrading ? null : nowIso,
        },
        { onConflict: "attempt_id,question_id" }
      );
    }
  }

  const finalStatus = hasManualQuestions ? params.submissionMode : "graded";
  const totalScore = autoScore;

  const updateFields: Record<string, unknown> = {
    status: finalStatus,
    submitted_at: nowIso,
    graded_at: hasManualQuestions ? null : nowIso,
    auto_score: autoScore,
    manual_score: 0,
    total_score: totalScore,
    max_score: maxScore,
  };
  if (params.studentNote !== undefined) {
    updateFields.student_note = params.studentNote;
  }

  const { data: updatedAttempt, error: updateErr } = await admin
    .from("exam_attempts")
    .update(updateFields)
    .eq("id", attempt.id)
    .eq("status", "in_progress")
    .select("*")
    .single();

  if (updateErr || !updatedAttempt) {
    throw new Error(updateErr?.message ?? "Phát hiện xung đột khi nộp bài");
  }

  await admin.from("grading_records").insert({
    school_id: params.schoolId,
    attempt_id: attempt.id,
    question_id: null,
    grader_id: null,
    previous_score: 0,
    new_score: totalScore,
    feedback:
      finalStatus === "graded"
        ? "Đã tự động chấm điểm khi nộp bài."
        : "Đã tiếp nhận bài nộp, chờ giáo viên chấm điểm.",
  });

  // Update assignment_student_status projection honoring configured scoring_method
  const { data: allScoresRows } = await admin
    .from("exam_attempts")
    .select("total_score, attempt_number")
    .eq("assignment_id", attempt.assignment_id)
    .eq("student_id", attempt.student_id)
    .neq("status", "in_progress")
    .order("attempt_number", { ascending: true });

  const scoringMethod = ((assignment as { scoring_method?: string } | null)?.scoring_method ??
    "highest") as ScoringMethod;
  const officialScore = computeOfficialScore(
    (allScoresRows ?? []).map((r) => Number(r.total_score ?? 0)),
    scoringMethod
  );

  await admin.from("assignment_student_status").upsert(
    {
      school_id: params.schoolId,
      assignment_id: attempt.assignment_id,
      student_id: attempt.student_id,
      status: finalStatus === "graded" ? "graded" : "submitted",
      best_score: officialScore,
      latest_attempt_id: attempt.id,
      last_activity_at: nowIso,
    },
    { onConflict: "assignment_id,student_id" }
  );

  const { data: seqRow } = await admin
    .from("exam_monitoring_events")
    .select("sequence_number")
    .eq("attempt_id", attempt.id)
    .order("sequence_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (assignment?.class_id) {
    await admin.from("exam_monitoring_events").insert({
      school_id: params.schoolId,
      class_id: assignment.class_id,
      assignment_id: attempt.assignment_id,
      attempt_id: attempt.id,
      student_id: attempt.student_id,
      event_type: "ATTEMPT_SUBMITTED",
      sequence_number: Number(seqRow?.sequence_number ?? 0) + 1,
      occurred_at: nowIso,
      received_at: nowIso,
      metadata: { submission_mode: params.submissionMode },
    });
  }

  // Notify teacher when student submits
  if (assignment) {
    const { data: notif } = await admin
      .from("notifications")
      .insert({
        school_id: params.schoolId,
        actor_id: attempt.student_id,
        type: "submission_received",
        title: `Có bài nộp mới: ${assignment.title}`,
        body:
          params.submissionMode === "auto_submitted"
            ? "Hệ thống đã tự động nộp bài khi hết thời gian làm bài."
            : "Học sinh vừa nộp bài thành công.",
        link: `/teacher/grading/${attempt.id}`,
      })
      .select("id")
      .single();

    if (notif) {
      await admin.from("user_notifications").insert({
        school_id: params.schoolId,
        notification_id: notif.id,
        user_id: assignment.teacher_id,
      });
    }
  }

  return { attempt: updatedAttempt, alreadySubmitted: false };
}
