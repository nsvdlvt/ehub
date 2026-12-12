import { notFound } from "next/navigation";
import { canAccessAssignment, requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";
import { canStudentViewScore } from "@/features/grading/visibility";
import { StudentAssignmentDetailView } from "@/components/student/student-assignment-detail-view";
import {
  StudentDocumentAssignmentClient,
  type StudentAssignmentDocumentFile,
  type StudentAttemptSummary,
  type StudentUploadedSubmissionFile,
} from "@/components/student/student-document-assignment-client";
import type {
  AssignmentMode,
  ResultVisibilityMode,
  SanitizedStudentQuestion,
  StudentAnswerPayload,
} from "@/types/database";

export default async function StudentClassAssignmentDetailPage({
  params,
}: {
  params: Promise<{ id: string; assignmentId: string }>;
}) {
  const { id: classParam, assignmentId } = await params;
  const user = await requireStudentUser();
  const [{ meta }, canAssign, supabase] = await Promise.all([
    loadStudentClassMeta(user, classParam),
    canAccessAssignment(user, assignmentId),
    createSupabaseServerClient(),
  ]);
  if (!canAssign) notFound();
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const { data: assignment } = await supabase
    .from("assignments")
    .select(
      "*, exam:exams(title, description, instructions, total_points, subject:subjects(name)), teacher:profiles!assignments_teacher_id_fkey(full_name)"
    )
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) notFound();

  const { data: attemptsRaw } = await supabase
    .from("exam_attempts")
    .select(
      "id, attempt_number, status, total_score, max_score, started_at, expires_at, submitted_at, student_note, teacher_feedback"
    )
    .eq("assignment_id", assignmentId)
    .eq("student_id", user.id)
    .order("attempt_number", { ascending: false });

  const mode = (assignment.assignment_mode ?? "interactive") as AssignmentMode;

  if (
    mode === "interactive" ||
    mode === "interactive_import" ||
    mode === "interactive_manual"
  ) {
    const { data: overviewMetaRaw } = await supabase.rpc(
      "get_student_assignment_overview_meta",
      { p_assignment_id: assignmentId }
    );
    const overviewMeta = (overviewMetaRaw ?? null) as {
      teacher_name?: string | null;
      subject_name?: string | null;
      exam_title?: string | null;
      exam_description?: string | null;
      exam_instructions?: string | null;
      total_points?: number | null;
    } | null;

    const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
    const subjObj = Array.isArray(examObj?.subject) ? examObj.subject[0] : examObj?.subject;
    const teacherObj = Array.isArray(assignment.teacher)
      ? assignment.teacher[0]
      : assignment.teacher;

    return (
      <StudentAssignmentDetailView
        backHref={`/student/classes/${meta.code}/assignments`}
        backLabel="Quay lại danh sách bài tập của lớp"
        assignment={{
          id: assignment.id,
          title: assignment.title,
          status: assignment.status,
          duration_minutes: assignment.duration_minutes,
          max_attempts: assignment.max_attempts,
          starts_at: assignment.starts_at,
          due_at: assignment.due_at,
          instructions: assignment.instructions,
          result_visibility: assignment.result_visibility,
          password_enabled: Boolean(assignment.password_enabled),
          fullscreen_monitoring: Boolean(assignment.fullscreen_monitoring),
          is_exam: Boolean(assignment.is_exam),
        }}
        examTitle={overviewMeta?.exam_title ?? examObj?.title ?? assignment.title}
        examDescription={
          overviewMeta?.exam_description ?? assignment.description ?? examObj?.description
        }
        examInstructions={
          overviewMeta?.exam_instructions ??
          assignment.instructions ??
          examObj?.instructions
        }
        subjectName={overviewMeta?.subject_name ?? subjObj?.name}
        teacherName={overviewMeta?.teacher_name ?? teacherObj?.full_name}
        totalPoints={Number(overviewMeta?.total_points ?? examObj?.total_points ?? 0)}
        attempts={(attemptsRaw ?? []).map(({id,attempt_number,status,started_at,expires_at,submitted_at})=>({id,attempt_number,status,started_at,expires_at,submitted_at,total_score:null,max_score:null}))}
      />
    );
  }

  // Original Document or Mixed Mode
  let attempts = (attemptsRaw ?? []) as StudentAttemptSummary[];
  let activeAttempt = attempts.find((a) => a.status === "in_progress") ?? null;

  // Enforce server deadline before rendering if active attempt expired
  if (
    activeAttempt &&
    assignment.is_timed &&
    new Date(activeAttempt.expires_at) <= new Date() &&
    assignment.auto_submit_on_expire
  ) {
    await finalizeAndGradeAttempt({
      attemptId: activeAttempt.id,
      schoolId,
      submissionMode: "auto_submitted",
    });
    const { data: refreshed } = await supabase
      .from("exam_attempts")
      .select(
        "id, attempt_number, status, total_score, max_score, started_at, expires_at, submitted_at, student_note, teacher_feedback"
      )
      .eq("assignment_id", assignmentId)
      .eq("student_id", user.id)
      .order("attempt_number", { ascending: false });
    attempts = (refreshed ?? []) as StudentAttemptSummary[];
    activeAttempt = attempts.find((a) => a.status === "in_progress") ?? null;
  }

  const pastAttempts = attempts.filter((a) => a.status !== "in_progress");

  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  const urlClient = hasServiceKey ? createSupabaseAdminClient() : supabase;

  // Only expose original_document, supporting_attachment and attachment files (never import_source, answer_key, or unreleased solution_file)
  const { data: fileRows } = await supabase
    .from("assignment_files")
    .select("id, storage_bucket, storage_path, file_name, mime_type, file_size")
    .eq("assignment_id", assignment.id)
    .in("file_role", ["original_document", "supporting_attachment", "attachment"])
    .order("created_at", { ascending: true });

  const documentFiles: StudentAssignmentDocumentFile[] = (
    await Promise.all(
      (fileRows ?? []).map(async (f) => {
        const { data: signed } = await urlClient.storage
          .from(f.storage_bucket)
          .createSignedUrl(f.storage_path, 60 * 60);
        if (!signed?.signedUrl) return null;
        return {
          id: f.id,
          fileName: f.file_name,
          mimeType: f.mime_type,
          fileSize: Number(f.file_size),
          signedUrl: signed.signedUrl,
        };
      })
    )
  ).filter((x): x is StudentAssignmentDocumentFile => Boolean(x));

  // Load files already uploaded to current active attempt
  let initialSubmissionFiles: StudentUploadedSubmissionFile[] = [];
  if (activeAttempt) {
    const { data: subFiles } = await supabase
      .from("submission_files")
      .select("id, storage_bucket, storage_path, file_name, mime_type, file_size, created_at")
      .eq("attempt_id", activeAttempt.id)
      .eq("student_id", user.id)
      .order("created_at", { ascending: true });

    initialSubmissionFiles = await Promise.all(
      (subFiles ?? []).map(async (sf) => {
        const { data: signed } = await urlClient.storage
          .from(sf.storage_bucket)
          .createSignedUrl(sf.storage_path, 60 * 60);
        return {
          id: sf.id,
          fileName: sf.file_name,
          mimeType: sf.mime_type,
          fileSize: Number(sf.file_size),
          signedUrl: signed?.signedUrl ?? null,
          createdAt: sf.created_at,
        };
      })
    );
  }

  // Load interactive questions & saved answers for Mixed Mode
  let questions: SanitizedStudentQuestion[] = [];
  const initialAnswers: Record<
    string,
    { answerData: StudentAnswerPayload; isFlagged: boolean }
  > = {};

  if (mode === "mixed" && activeAttempt && assignment.exam_version_id) {
    const [{ data: rawQuestions }, { data: savedRows }] = await Promise.all([
      supabase.rpc("get_attempt_questions_sanitized", {
        p_attempt_id: activeAttempt.id,
      }),
      supabase
        .from("student_answers")
        .select("question_id, answer_data, is_flagged")
        .eq("attempt_id", activeAttempt.id)
        .eq("school_id", schoolId),
    ]);

    if (Array.isArray(rawQuestions)) {
      questions = rawQuestions as SanitizedStudentQuestion[];
    }
    for (const row of savedRows ?? []) {
      initialAnswers[row.question_id] = {
        answerData: (row.answer_data ?? {}) as StudentAnswerPayload,
        isFlagged: Boolean(row.is_flagged),
      };
    }
  }

  const showScoreOnHistory = canStudentViewScore({
    ...assignment,
    result_visibility: assignment.result_visibility as ResultVisibilityMode,
    results_released: Boolean(assignment.results_released),
    due_at: assignment.due_at,
  });

  return (
    <StudentDocumentAssignmentClient
      key={`${activeAttempt?.id ?? "idle"}-${initialSubmissionFiles.length}`}
      backHref={`/student/classes/${meta.code}/assignments`}
      assignment={{
        id: assignment.id,
        title: assignment.title,
        description: assignment.description,
        instructions: assignment.instructions,
        assignment_mode: mode,
        is_timed: Boolean(assignment.is_timed ?? true),
        duration_minutes: assignment.duration_minutes,
        starts_at: assignment.starts_at,
        due_at: assignment.due_at,
        max_attempts: assignment.max_attempts,
        allow_early_submit: Boolean(assignment.allow_early_submit ?? true),
        auto_submit_on_expire: Boolean(assignment.auto_submit_on_expire ?? true),
        allow_late_submission: Boolean(assignment.allow_late_submission),
        allow_resubmission: Boolean(assignment.allow_resubmission),
        max_files: Number(assignment.max_files ?? 3),
        max_file_size_mb: Number(assignment.max_file_size_mb ?? 20),
        allowed_file_types: assignment.allowed_file_types ?? ["pdf", "docx", "png", "jpg"],
        show_feedback: Boolean(assignment.show_feedback ?? true),
        status: assignment.status,
      }}
      documentFiles={documentFiles}
      activeAttempt={activeAttempt}
      initialSubmissionFiles={initialSubmissionFiles}
      pastAttempts={showScoreOnHistory?pastAttempts:pastAttempts.map(a=>({...a,total_score:null,max_score:null,teacher_feedback:null}))}
      questions={questions}
      initialAnswers={initialAnswers}
      serverNowIso={new Date().toISOString()}
      showScoreOnHistory={showScoreOnHistory}
    />
  );
}
