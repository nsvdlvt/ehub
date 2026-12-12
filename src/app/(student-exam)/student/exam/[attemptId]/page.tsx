import { notFound, redirect } from "next/navigation";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";
import { ExamRunnerClient } from "@/components/exam/exam-runner-client";
import type { SanitizedStudentQuestion, StudentAnswerPayload } from "@/types/database";

export default async function StudentExamRunnerPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();

  const { data: attempt } = await supabase
    .from("exam_attempts")
    .select(
      "id, school_id, student_id, assignment_id, status, expires_at, assignment:assignments(title, shuffle_options, assignment_mode, is_timed, auto_submit_on_expire, fullscreen_monitoring, class:classes(code))"
    )
    .eq("id", attemptId)
    .eq("student_id", user.id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!attempt) notFound();

  const assignmentObj = Array.isArray(attempt.assignment)
    ? attempt.assignment[0]
    : attempt.assignment;

  if (
    assignmentObj?.assignment_mode === "original_document" ||
    assignmentObj?.assignment_mode === "mixed"
  ) {
    const clsObj = Array.isArray(assignmentObj.class)
      ? assignmentObj.class[0]
      : assignmentObj.class;
    const classSlug = clsObj?.code;
    if (classSlug) {
      redirect(`/student/classes/${classSlug}/assignments/${attempt.assignment_id}`);
    }
  }

  if (attempt.status !== "in_progress") {
    redirect(`/student/results/${attempt.id}`);
  }

  // Server-side deadline check before rendering
  if (new Date(attempt.expires_at) <= new Date()) {
    await finalizeAndGradeAttempt({
      attemptId: attempt.id,
      schoolId: user.schoolId!,
      submissionMode: "auto_submitted",
    });
    redirect(`/student/results/${attempt.id}`);
  }

  // Load sanitized questions via SECURITY DEFINER RPC (never includes is_correct or answer_key)
  const { data: rawQuestions, error: qErr } = await supabase.rpc(
    "get_attempt_questions_sanitized",
    { p_attempt_id: attemptId }
  );

  if (qErr || !Array.isArray(rawQuestions)) {
    notFound();
  }

  // Generate short-lived signed URLs for question media
  const questions: SanitizedStudentQuestion[] = await Promise.all(
    (rawQuestions as SanitizedStudentQuestion[]).map(async (q) => {
      const signedMedia = await Promise.all(
        (q.media ?? []).map(async (m) => {
          const { data: signed } = await supabase.storage
            .from(m.storage_bucket || "question-media")
            .createSignedUrl(m.storage_path, 60 * 60 * 3);
          return { ...m, signed_url: signed?.signedUrl ?? null };
        })
      );
      return { ...q, media: signedMedia };
    })
  );

  // Restore saved answers
  const { data: savedRows } = await supabase
    .from("student_answers")
    .select("question_id, answer_data, is_flagged")
    .eq("attempt_id", attemptId)
    .eq("school_id", user.schoolId!);

  const initialAnswers: Record<
    string,
    { answerData: StudentAnswerPayload; isFlagged: boolean }
  > = {};

  for (const row of savedRows ?? []) {
    initialAnswers[row.question_id] = {
      answerData: (row.answer_data ?? {}) as StudentAnswerPayload,
      isFlagged: Boolean(row.is_flagged),
    };
  }

  // Load full-exam listening audio files cleanly with short-lived signed URLs
  const { data: audioRows } = await supabase
    .from("assignment_files")
    .select("id, file_name, storage_path, reading_group_id")
    .eq("assignment_id", attempt.assignment_id)
    .eq("file_role", "listening_audio")
    .order("audio_order", { ascending: true })
    .order("created_at", { ascending: true });

  const audioFiles = await Promise.all(
    (audioRows ?? []).map(async (f) => {
      const { data: signed } = await supabase.storage
        .from("assignment-files")
        .createSignedUrl(f.storage_path, 60 * 60 * 4);
      return {
        id: f.id,
        fileName: f.file_name,
        readingGroupId: f.reading_group_id as string | null,
        signedUrl: signed?.signedUrl ?? null,
      };
    })
  );

  return (
    <ExamRunnerClient
      attemptId={attempt.id}
      examTitle={assignmentObj?.title ?? "Bài tập trực tuyến"}
      expiresAt={attempt.expires_at}
      serverNowIso={new Date().toISOString()}
      isTimed={Boolean(assignmentObj?.is_timed ?? true)}
      autoSubmitOnExpire={Boolean(assignmentObj?.auto_submit_on_expire ?? true)}
      fullscreenMonitoring={Boolean(assignmentObj?.fullscreen_monitoring)}
      audioFiles={audioFiles}
      questions={questions}
      initialAnswers={initialAnswers}
    />
  );
}
