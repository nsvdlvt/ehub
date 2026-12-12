import { isInteractiveMode } from "@/features/grading/interactive-mode";
import { CompletedResult } from "@/components/exam/completed-result";
import { notFound, redirect } from "next/navigation";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  GradingDetailClient,
  type GradableQuestionItem,
  type TeacherGradingSubmissionFile,
} from "@/components/grading/grading-detail-client";
import type { AssignmentMode, QuestionType, RichTextDoc, StudentAnswerPayload } from "@/types/database";

export default async function TeacherGradingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: attemptId } = await params;
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();

  const { data: attempt } = await supabase
    .from("exam_attempts")
    .select(
      "*, assignment:assignments(id, title, assignment_mode, class:classes(code)), student:profiles!exam_attempts_student_id_fkey(full_name, email)"
    )
    .eq("id", attemptId)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!attempt) notFound();
  if (!(await canAccessAssignment(user, attempt.assignment_id))) notFound();

  const aObjForRedirect = Array.isArray(attempt.assignment)
    ? attempt.assignment[0]
    : attempt.assignment;
  const clsForRedirect = Array.isArray(aObjForRedirect?.class)
    ? aObjForRedirect.class[0]
    : aObjForRedirect?.class;

  // CRITICAL SECURITY: Prevent teachers from opening or viewing in-progress attempt answers
  if (attempt.status === "in_progress") {
    const classSlug = clsForRedirect?.code;
    redirect(
      classSlug
        ? `/teacher/classes/${classSlug}/assignments/${attempt.assignment_id}/monitor?blockedInProgress=1`
        : `/teacher/assignments/${attempt.assignment_id}/monitor?blockedInProgress=1`
    );
  }

  if (attempt.status==="graded" && isInteractiveMode(aObjForRedirect?.assignment_mode) && attempt.exam_version_id) {
    const { data, error } = await supabase.rpc("completed_exam_review", {
      p_attempt_id: attemptId, p_teacher: true,
    });
    if (error) throw error;
    if (!data) notFound();
    if (data.objective) return <CompletedResult id={attemptId} teacher={true} payload={data} />;
  }
  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  const urlClient = hasServiceKey ? createSupabaseAdminClient() : supabase;

  const [{ data: questions }, { data: answers }, { data: subFiles }, { data: history }] =
    await Promise.all([
      attempt.exam_version_id
        ? urlClient
            .from("questions")
            .select("*, question_options(*)")
            .eq("exam_version_id", attempt.exam_version_id)
            .order("order_index")
        : Promise.resolve({ data: [] }),
      urlClient.from("student_answers").select("*").eq("attempt_id", attemptId),
      supabase
        .from("submission_files")
        .select("id, storage_bucket, storage_path, file_name, mime_type, file_size, created_at")
        .eq("attempt_id", attemptId)
        .order("created_at", { ascending: true }),
      supabase
        .from("grading_records")
        .select("id, question_id, previous_score, new_score, feedback, grading_type, created_at")
        .eq("attempt_id", attemptId)
        .order("created_at", { ascending: false }),
    ]);

  const submissionFiles: TeacherGradingSubmissionFile[] = await Promise.all(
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

  const answerMap = new Map((answers ?? []).map((a) => [a.question_id as string, a]));

  const items: GradableQuestionItem[] = await Promise.all(
    (questions ?? []).map(async (q) => {
      const ans = answerMap.get(q.id);
      const ansData = (ans?.answer_data ?? {}) as StudentAnswerPayload;
      let uploadedFileUrl: string | null = null;
      if (q.question_type === "file_upload" && ansData.file_path) {
        const { data: signed } = await urlClient.storage
          .from("student-submissions")
          .createSignedUrl(ansData.file_path, 60 * 60);
        uploadedFileUrl = signed?.signedUrl ?? null;
      }

      const opts = (Array.isArray(q.question_options) ? q.question_options : []).sort(
        (a: { order_index: number }, b: { order_index: number }) =>
          a.order_index - b.order_index
      );

      return {
        questionId: q.id,
        questionType: q.question_type as QuestionType,
        promptJson: q.prompt_json as RichTextDoc,
        promptText: q.prompt_text,
        maxPoints: Number(q.points ?? 0),
        pointsAwarded: Number(ans?.points_awarded ?? 0),
        isCorrect: ans?.is_correct ?? null,
        answerData: ansData,
        graderFeedback: ans?.grader_feedback ?? "",
        options: opts.map((o: Record<string, unknown>) => ({
          id: String(o.id),
          label: String(o.label ?? ""),
          content_text: String(o.content_text ?? ""),
          is_correct: Boolean(o.is_correct),
        })),
        sampleAnswer:
          typeof q.answer_key?.sample_answer === "string"
            ? q.answer_key.sample_answer
            : undefined,
        uploadedFileUrl,
      };
    })
  );

  const stu = Array.isArray(attempt.student) ? attempt.student[0] : attempt.student;
  const aObj = Array.isArray(attempt.assignment)
    ? attempt.assignment[0]
    : attempt.assignment;
  const clsObj = aObj && Array.isArray(aObj.class) ? aObj.class[0] : aObj?.class;
  const backHref = clsObj?.code
    ? `/teacher/classes/${clsObj.code}/assignments/${attempt.assignment_id}`
    : "/teacher/grading";

  return (
    <GradingDetailClient
      attemptId={attempt.id}
      assignmentId={attempt.assignment_id}
      assignmentTitle={aObj?.title ?? "Bài tập"}
      assignmentMode={(aObj?.assignment_mode ?? "interactive") as AssignmentMode}
      backHref={backHref}
      studentName={stu?.full_name || "Học sinh"}
      studentEmail={stu?.email || ""}
      startedAt={attempt.started_at}
      submittedAt={attempt.submitted_at}
      studentNote={attempt.student_note ?? null}
      initialOverallFeedback={attempt.teacher_feedback ?? ""}
      initialDirectScore={Number(attempt.total_score ?? 0)}
      directMaxScore={Number(attempt.max_score ?? 10) || 10}
      submissionFiles={submissionFiles}
      items={items}
      history={history ?? []}
    />
  );
}
