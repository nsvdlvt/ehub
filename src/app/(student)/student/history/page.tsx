import Link from "next/link";
import { History } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { canStudentViewScore } from "@/features/grading/visibility";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import type { ResultVisibilityMode } from "@/types/database";

interface HistoryRow {
  id: string;
  assignmentTitle: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  scoreLabel: string;
}

const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  in_progress: "Đang làm",
  submitted: "Đã nộp",
  auto_submitted: "Tự động nộp",
  graded: "Đã chấm",
};

export default async function StudentHistoryPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();

  const { data: attempts } = await supabase
    .from("exam_attempts")
    .select(
      "id, attempt_number, status, started_at, submitted_at, total_score, max_score, assignment:assignments(title, due_at, result_visibility, student_result_permission, result_release_mode, result_release_at, results_released)"
    )
    .eq("school_id", user.schoolId!)
    .eq("student_id", user.id)
    .order("started_at", { ascending: false });

  const rows: HistoryRow[] = (attempts ?? []).map((att) => {
    const aObj = Array.isArray(att.assignment) ? att.assignment[0] : att.assignment;
    const visible =
      att.status !== "in_progress" &&
      aObj &&
      canStudentViewScore({
        ...aObj, result_visibility: aObj.result_visibility as ResultVisibilityMode,
        results_released: Boolean(aObj.results_released),
        due_at: aObj.due_at,
      });

    return {
      id: att.id,
      assignmentTitle: aObj?.title ?? "Bài thi",
      attemptNumber: att.attempt_number,
      status: att.status,
      startedAt: att.started_at,
      submittedAt: att.submitted_at,
      scoreLabel:
        att.status === "in_progress"
          ? "Đang làm"
          : visible
            ? formatScore(Number(att.total_score), Number(att.max_score))
            : "Chờ công bố",
    };
  });

  const columns: DataTableColumn<HistoryRow>[] = [
    {
      key: "exam",
      header: "Bài thi",
      render: (r) => <span className="font-medium">{r.assignmentTitle}</span>,
    },
    {
      key: "attempt",
      header: "Lượt",
      render: (r) => <span>#{r.attemptNumber}</span>,
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (r) => (
        <Badge variant="outline">
          {ATTEMPT_STATUS_LABELS[r.status] ?? r.status}
        </Badge>
      ),
    },
    {
      key: "started",
      header: "Bắt đầu",
      render: (r) => (
        <span className="text-xs text-muted-foreground">{formatDateTime(r.startedAt)}</span>
      ),
    },
    {
      key: "score",
      header: "Điểm",
      render: (r) => <span className="font-semibold">{r.scoreLabel}</span>,
    },
    {
      key: "action",
      header: "",
      className: "text-right",
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link
            href={
              r.status === "in_progress"
                ? `/student/exam/${r.id}`
                : `/student/results/${r.id}`
            }
          >
            {r.status === "in_progress" ? "Tiếp tục" : "Mở"}
          </Link>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Lịch sử làm bài</h1>
        <p className="text-sm text-muted-foreground">
          Nhật ký đầy đủ theo thời gian của tất cả các lượt thi của bạn.
        </p>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.id}
        emptyState={
          <EmptyState
            icon={History}
            title="Chưa có lịch sử làm bài"
            description="Các lượt thi đang làm và đã nộp của bạn sẽ được ghi lại tại đây."
          />
        }
      />
    </div>
  );
}
