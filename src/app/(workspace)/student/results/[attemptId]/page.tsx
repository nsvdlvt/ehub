import { isInteractiveMode } from "@/features/grading/interactive-mode";
import { CompletedResult } from "@/components/exam/completed-result";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Award, CheckCircle2, Download, FileText, Lock, XCircle } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import {
  canStudentViewCorrectAnswers,
  canStudentViewExplanations,
  canStudentViewScore,
} from "@/features/grading/visibility";
import type {
  ResultReleaseMode,
  StudentResultPermission,
} from "@/features/grading/exam-policies";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import type { ResultVisibilityMode, StudentAnswerPayload } from "@/types/database";

const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  submitted: "Đã nộp",
  auto_submitted: "Tự động nộp",
  graded: "Đã chấm",
};

export default async function StudentResultDetailPage({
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
      "*, assignment:assignments(id, title, assignment_mode, due_at, result_visibility, results_released, student_result_permission, result_release_mode, result_release_at, prevent_answer_review, solution_visible_to_students, solution_video_url)"
    )
    .eq("id", attemptId)
    .eq("student_id", user.id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!attempt) notFound();
  if (attempt.status === "in_progress") {
    redirect(`/student/exam/${attempt.id}`);
  }

  const aObj = Array.isArray(attempt.assignment)
    ? attempt.assignment[0]
    : attempt.assignment;

  const policy = aObj
    ? {
        result_visibility: aObj.result_visibility as ResultVisibilityMode,
        results_released: Boolean(aObj.results_released),
        due_at: aObj.due_at,
        student_result_permission: aObj.student_result_permission as
          | StudentResultPermission
          | undefined,
        result_release_mode: aObj.result_release_mode as ResultReleaseMode | undefined,
        result_release_at: aObj.result_release_at ?? null,
        prevent_answer_review: Boolean(aObj.prevent_answer_review),
      }
    : null;

  const showScore = policy ? canStudentViewScore(policy) : false;
  const showAnswers = policy ? canStudentViewCorrectAnswers(policy) : false;
  const showExplanations = policy ? canStudentViewExplanations(policy) : false;
  const showSolutionAssets =
    showExplanations ||
    (showScore && Boolean(aObj?.solution_visible_to_students));

  // Load questions ONLY if showAnswers is permitted and exam_version_id exists
  if (attempt.status==="graded" && isInteractiveMode(aObj?.assignment_mode) && attempt.exam_version_id) {
    const { data, error } = await supabase.rpc("completed_exam_review", {
      p_attempt_id: attemptId, p_teacher: false,
    });
    if (error) throw error;
    if (!data) notFound();
    if (data.objective) return <CompletedResult id={attemptId} teacher={false} payload={data} />;
  }
  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  const urlClient = hasServiceKey ? createSupabaseAdminClient() : supabase;

  const [{ data: questions }, { data: answers }, { data: subFiles }, { data: solFilesRaw }] =
    await Promise.all([
      showAnswers && attempt.exam_version_id
        ? urlClient
            .from("questions")
            .select("*, question_options(*)")
            .eq("exam_version_id", attempt.exam_version_id)
            .order("order_index")
        : Promise.resolve({ data: [] }),
      urlClient.from("student_answers").select("*").eq("attempt_id", attempt.id),
      supabase
        .from("submission_files")
        .select("id, storage_bucket, storage_path, file_name, file_size")
        .eq("attempt_id", attempt.id)
        .order("created_at", { ascending: true }),
      showSolutionAssets && aObj?.id
        ? supabase
            .from("assignment_files")
            .select("id, storage_bucket, storage_path, file_name, mime_type")
            .eq("assignment_id", aObj.id)
            .eq("file_role", "solution_file")
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] }),
    ]);

  const [submissionFiles, solutionFiles] = await Promise.all([
    Promise.all(
      (subFiles ?? []).map(async (sf) => {
        const { data: signed } = await urlClient.storage
          .from(sf.storage_bucket)
          .createSignedUrl(sf.storage_path, 60 * 60);
        return {
          id: sf.id,
          fileName: sf.file_name,
          signedUrl: signed?.signedUrl ?? null,
        };
      })
    ),
    Promise.all(
      (solFilesRaw ?? []).map(async (sf) => {
        const { data: signed } = await urlClient.storage
          .from(sf.storage_bucket)
          .createSignedUrl(sf.storage_path, 60 * 60);
        return {
          id: sf.id,
          fileName: sf.file_name,
          signedUrl: signed?.signedUrl ?? null,
        };
      })
    ),
  ]);

  const answerMap = new Map((answers ?? []).map((a) => [a.question_id, a]));
  const statusLabel = ATTEMPT_STATUS_LABELS[attempt.status] ?? attempt.status;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div>
        <Link
          href="/student/results"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại Kết quả
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {aObj?.title ?? "Kết quả bài thi"}
        </h1>
        <p className="text-xs text-muted-foreground">
          Lượt #{attempt.attempt_number} • Đã nộp{" "}
          {formatDateTime(attempt.submitted_at)}
        </p>
      </div>

      {/* Score Summary */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              {showScore ? <Award className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
            </div>
            <div>
              <CardTitle>
                {showScore
                  ? formatScore(Number(attempt.total_score), Number(attempt.max_score))
                  : "Kết quả đang chờ công bố"}
              </CardTitle>
              <CardDescription>
                {showScore
                  ? `Trạng thái: ${statusLabel}`
                  : "Giáo viên sẽ công bố điểm theo cài đặt hiển thị của bài thi."}
              </CardDescription>
            </div>
          </div>
          <Badge variant={attempt.status === "graded" ? "success" : "warning"}>
            {statusLabel}
          </Badge>
        </CardHeader>
        {showScore && attempt.teacher_feedback ? (
          <CardContent className="border-t border-border pt-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Nhận xét của giáo viên
            </p>
            <p className="whitespace-pre-wrap">{attempt.teacher_feedback}</p>
          </CardContent>
        ) : null}
      </Card>

      {/* Submitted Files & Note (Original Document / Mixed mode) */}
      {submissionFiles.length > 0 || attempt.student_note ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tệp bài làm &amp; Ghi chú đã nộp</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {attempt.student_note ? (
              <div className="rounded-xl bg-muted/40 p-3">
                <p className="font-semibold text-muted-foreground mb-1">Ghi chú của bạn:</p>
                <p className="whitespace-pre-wrap text-foreground">{attempt.student_note}</p>
              </div>
            ) : null}
            {submissionFiles.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {submissionFiles.map((sf) => (
                  <Button key={sf.id} variant="outline" size="sm" asChild>
                    <a
                      href={sf.signedUrl ?? "#"}
                      download={sf.fileName}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {sf.fileName}
                      <Download className="h-3.5 w-3.5 ml-1" />
                    </a>
                  </Button>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Solutions (files + video) ONLY when permitted */}
      {showSolutionAssets && (solutionFiles.length > 0 || aObj?.solution_video_url) ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lời giải toàn bài</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {solutionFiles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {solutionFiles.map((sf) => (
                  <Button key={sf.id} variant="outline" size="sm" asChild>
                    <a
                      href={sf.signedUrl ?? "#"}
                      download={sf.fileName}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {sf.fileName}
                      <Download className="h-3.5 w-3.5 ml-1" />
                    </a>
                  </Button>
                ))}
              </div>
            )}
            {aObj?.solution_video_url && (
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="mb-1.5 font-semibold text-foreground">Video lời giải chi tiết:</p>
                <a
                  href={aObj.solution_video_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline break-all"
                >
                  {aObj.solution_video_url}
                </a>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Answer Key Breakdown (ONLY when allowed!) */}
      {!showAnswers ? (
        <Card>
          <CardContent className="flex items-center gap-3 py-8 text-sm text-muted-foreground">
            <Lock className="h-5 w-5 shrink-0 text-amber-500" />
            <span>
              Chi tiết đáp án và giải thích câu hỏi hiện đang được ẩn cho đến khi giáo viên công bố hoặc sau hạn nộp.
            </span>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {(questions ?? []).map((q, idx) => {
            const ans = answerMap.get(q.id);
            const ansData = (ans?.answer_data ?? {}) as StudentAnswerPayload;
            const opts = Array.isArray(q.question_options)
              ? [...q.question_options].sort((a, b) => a.order_index - b.order_index)
              : [];
            return (
              <Card key={q.id}>
                <CardHeader className="flex flex-row items-center justify-between border-b border-border bg-muted/20 py-3">
                  <div className="flex items-center gap-2">
                    <Badge>Câu {idx + 1}</Badge>
                    {ans?.is_correct === true ? (
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Đúng
                      </Badge>
                    ) : ans?.is_correct === false ? (
                      <Badge variant="destructive" className="gap-1">
                        <XCircle className="h-3 w-3" /> Sai
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Đã chấm</Badge>
                    )}
                  </div>
                  <span className="text-xs font-semibold">
                    {Number(ans?.points_awarded ?? 0)} / {q.points} điểm
                  </span>
                </CardHeader>
                <CardContent className="space-y-3 pt-4">
                  <RichTextRenderer
                    doc={q.prompt_json}
                    fallbackText={q.prompt_text}
                    className="text-sm"
                  />

                  {opts.length > 0 ? (
                    <div className="space-y-1.5 text-sm">
                      {opts.map((opt) => {
                        const chosen =
                          ansData.selected_option_id === opt.id ||
                          ansData.selected_option_ids?.includes(opt.id);
                        return (
                          <div
                            key={opt.id}
                            className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                              opt.is_correct
                                ? "border-emerald-500/40 bg-emerald-500/10"
                                : chosen
                                  ? "border-destructive/40 bg-destructive/10"
                                  : "border-border"
                            }`}
                          >
                            <span>
                              <strong className="mr-2 font-mono text-xs">{opt.label}.</strong>
                              {opt.content_text}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {chosen ? "Lựa chọn của bạn" : ""} {opt.is_correct ? "✓ Đáp án đúng" : ""}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : ansData.text_value ? (
                    <div className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
                      <p className="text-xs font-semibold text-muted-foreground mb-1">
                        Câu trả lời của bạn
                      </p>
                      <p className="whitespace-pre-wrap">{ansData.text_value}</p>
                    </div>
                  ) : null}

                  {showExplanations && q.explanation_json ? (
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs">
                      <p className="font-semibold mb-1">Giải thích</p>
                      <RichTextRenderer doc={q.explanation_json} />
                    </div>
                  ) : null}

                  {ans?.grader_feedback ? (
                    <p className="text-xs text-muted-foreground">
                      <strong>Nhận xét của giáo viên:</strong> {ans.grader_feedback}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
