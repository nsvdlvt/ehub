import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  Maximize2,
  PlayCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StartExamButton } from "@/components/student/start-exam-button";
import { RESULT_VISIBILITY_LABELS } from "@/constants/app";
import { formatDateTime } from "@/lib/utils/cn";
import type { ResultVisibilityMode } from "@/types/database";

export function StudentAssignmentDetailView({
  backHref,
  backLabel,
  assignment,
  examTitle,
  examDescription,
  examInstructions,
  subjectName,
  teacherName,
  totalPoints,
  attempts,
}: {
  backHref: string;
  backLabel: string;
  assignment: {
    id: string;
    title: string;
    status: string;
    duration_minutes: number;
    max_attempts: number;
    starts_at: string | null;
    due_at: string | null;
    instructions: string | null;
    result_visibility: string;
    password_enabled?: boolean;
    fullscreen_monitoring?: boolean;
    is_exam?: boolean;
  };
  examTitle: string;
  examDescription?: string | null;
  examInstructions?: string | null;
  subjectName?: string | null;
  teacherName?: string | null;
  totalPoints: number;
  attempts: Array<{
    id: string;
    attempt_number: number;
    status: string;
    total_score: number | null;
    max_score: number | null;
    submitted_at: string | null;
  }>;
}) {
  const inProgress = attempts.find((a) => a.status === "in_progress");
  const attemptsUsed = attempts.length;
  const now = new Date();
  const notOpenedYet = Boolean(
    assignment.starts_at && new Date(assignment.starts_at) > now
  );
  const pastDue = Boolean(assignment.due_at && new Date(assignment.due_at) < now);
  const reachedMax = !inProgress && attemptsUsed >= assignment.max_attempts;
  const cannotStart =
    assignment.status !== "published" || notOpenedYet || pastDue || reachedMax;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={backHref}
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{assignment.title}</h1>
        <p className="text-sm text-muted-foreground">
          {subjectName ? `${subjectName} • ` : ""}
          Giáo viên: {teacherName || "Giáo viên"}
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{examTitle}</CardTitle>
              <CardDescription className="mt-1">
                {examDescription || "Vui lòng đọc kỹ quy định trước khi bắt đầu làm bài."}
              </CardDescription>
            </div>
            <Badge variant={assignment.status === "published" ? "success" : "secondary"}>
              {assignment.status === "published"
                ? "Đang mở"
                : assignment.status === "closed"
                  ? "Đã đóng"
                  : "Bản nháp"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Thời lượng</p>
              <p className="mt-0.5 flex items-center gap-1.5 font-semibold">
                <Clock className="h-4 w-4 text-primary" />
                {assignment.duration_minutes} phút
              </p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Số lượt làm bài</p>
              <p className="mt-0.5 flex items-center gap-1.5 font-semibold">
                <FileText className="h-4 w-4 text-accent" />
                {attemptsUsed} / {assignment.max_attempts}
              </p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Tổng điểm</p>
              <p className="mt-0.5 flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {totalPoints} điểm
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm space-y-2">
            <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
              Lịch thi &amp; Quy định
            </p>
            <p>
              Mở lúc: <strong>{formatDateTime(assignment.starts_at)}</strong> • Hạn nộp:{" "}
              <strong>{formatDateTime(assignment.due_at)}</strong>
            </p>
            <p className="text-xs text-muted-foreground">
              Chế độ hiển thị kết quả:{" "}
              {RESULT_VISIBILITY_LABELS[assignment.result_visibility as ResultVisibilityMode]}
            </p>
            {(assignment.password_enabled || assignment.fullscreen_monitoring || assignment.is_exam) && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {assignment.is_exam && <Badge variant="secondary">Bài kiểm tra / Thi</Badge>}
                {assignment.password_enabled && (
                  <Badge variant="outline" className="gap-1">
                    <KeyRound className="h-3 w-3" /> Yêu cầu mật khẩu
                  </Badge>
                )}
                {assignment.fullscreen_monitoring && (
                  <Badge variant="outline" className="gap-1">
                    <Maximize2 className="h-3 w-3" /> Giám sát toàn màn hình
                  </Badge>
                )}
              </div>
            )}
            {(assignment.instructions || examInstructions) ? (
              <p className="pt-2 border-t border-border whitespace-pre-wrap">
                {assignment.instructions || examInstructions}
              </p>
            ) : null}
          </div>

          {inProgress ? (
            <Button size="lg" className="w-full sm:w-auto" asChild>
              <Link href={`/student/exam/${inProgress.id}`}>
                <PlayCircle className="h-4 w-4" />
                Tiếp tục bài đang làm
              </Link>
            </Button>
          ) : (
            <div className="space-y-2">
              <StartExamButton
                assignmentId={assignment.id}
                disabled={cannotStart}
                passwordEnabled={Boolean(assignment.password_enabled)}
                label={
                  notOpenedYet
                    ? "Chưa đến giờ mở"
                    : pastDue
                      ? "Đã quá hạn"
                      : reachedMax
                        ? "Đã hết lượt làm bài"
                        : "Bắt đầu làm bài"
                }
              />
            </div>
          )}
        </CardContent>
      </Card>

      {attempts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Các lượt làm bài trước đây</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {attempts.map((att) => (
              <div
                key={att.id}
                className="flex items-center justify-between rounded-xl border border-border p-3 text-sm"
              >
                <div>
                  <p className="font-medium">Lượt #{att.attempt_number}</p>
                  <p className="text-xs text-muted-foreground">
                    {att.status === "in_progress"
                      ? "Đang làm bài"
                      : `Đã nộp lúc ${formatDateTime(att.submitted_at)}`}
                  </p>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link
                    href={
                      att.status === "in_progress"
                        ? `/student/exam/${att.id}`
                        : `/student/results/${att.id}`
                    }
                  >
                    {att.status === "in_progress" ? "Tiếp tục" : "Xem kết quả"}
                  </Link>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
