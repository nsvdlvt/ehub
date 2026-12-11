"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BarChart3, CheckCircle2, Lock, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface StudentStatusRow {
  studentId: string;
  fullName: string;
  email: string;
  status: string;
  attemptsUsed: number;
  bestScore: number | null;
  maxScore: number;
  latestAttemptId: string | null;
  startedAt?: string | null;
  submittedAt?: string | null;
  fileCount?: number;
  studentNote?: string | null;
  lastActivityAt: string | null;
}

export function AssignmentDetailClient({
  assignment,
  studentStatuses,
  classId,
  classCode,
}: {
  assignment: {
    id: string;
    title: string;
    examTitle: string;
    status: string;
    resultsReleased: boolean;
    allowResubmission?: boolean;
    durationMinutes: number;
    maxAttempts: number;
    startsAt: string | null;
    dueAt: string | null;
  };
  studentStatuses: StudentStatusRow[];
  classId?: string;
  classCode?: string;
}) {
  const classSlug = classCode ?? classId;
  const router = useRouter();
  const [updating, setUpdating] = useState(false);

  const patchAssignment = async (payload: Record<string, unknown>, message: string) => {
    setUpdating(true);
    try {
      const res = await fetch(`/api/teacher/assignments/${assignment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        toast.error("Không thể cập nhật bài giao");
        return;
      }
      toast.success(message);
      router.refresh();
    } finally {
      setUpdating(false);
    }
  };

  const statusLabels: Record<string, string> = {
    graded: "Đã chấm",
    submitted: "Đã nộp",
    in_progress: "Đang làm",
    not_started: "Chưa làm",
    overdue: "Quá hạn",
  };

  const columns: DataTableColumn<StudentStatusRow>[] = [
    {
      key: "student",
      header: "Học sinh",
      render: (row) => (
        <div>
          <p className="font-medium">{row.fullName || "Học sinh"}</p>
          <p className="text-xs text-muted-foreground">{row.email}</p>
          {row.studentNote ? (
            <p className="mt-0.5 text-[11px] text-primary line-clamp-1">
              Ghi chú: {row.studentNote}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (row) => (
        <div className="space-y-1">
          <Badge
            variant={
              row.status === "graded"
                ? "success"
                : row.status === "submitted"
                  ? "warning"
                  : row.status === "overdue"
                    ? "destructive"
                    : row.status === "in_progress"
                      ? "default"
                      : "secondary"
            }
          >
            {statusLabels[row.status] ?? row.status.replace("_", " ")}
          </Badge>
          {row.fileCount ? (
            <p className="text-[11px] text-muted-foreground">{row.fileCount} file đính kèm</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "attempts",
      header: "Thời gian làm / Nộp",
      render: (row) => (
        <div className="text-xs text-muted-foreground space-y-0.5">
          <p>Lượt: {row.attemptsUsed} / {assignment.maxAttempts}</p>
          {row.submittedAt ? (
            <p>Nộp: {formatDateTime(row.submittedAt)}</p>
          ) : row.startedAt ? (
            <p>Mở: {formatDateTime(row.startedAt)}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "score",
      header: "Điểm cao nhất",
      render: (row) => (
        <span className="font-semibold">
          {row.bestScore !== null ? formatScore(row.bestScore, row.maxScore) : "—"}
        </span>
      ),
    },
    {
      key: "activity",
      header: "Hoạt động gần nhất",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {formatDateTime(row.lastActivityAt)}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      className: "text-right",
      render: (row) =>
        row.latestAttemptId ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/teacher/grading/${row.latestAttemptId}`}>Chấm / Xem lại</Link>
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">Chưa có lượt làm</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={classSlug ? `/teacher/classes/${classSlug}/assignments` : "/teacher/assignments"}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {classSlug ? "Quay lại bài tập của lớp" : "Quay lại danh sách bài giao"}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{assignment.title}</h1>
          <p className="text-sm text-muted-foreground">
            Đề thi: {assignment.examTitle} • {assignment.durationMinutes} phút • Hạn nộp{" "}
            {formatDateTime(assignment.dueAt)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {assignment.status === "draft" ? (
            <Button
              disabled={updating}
              onClick={() => patchAssignment({ status: "published" }, "Đã giao bài thi")}
            >
              <Send className="h-4 w-4" />
              Giao ngay
            </Button>
          ) : null}
          {assignment.status === "published" ? (
            <Button
              variant="outline"
              disabled={updating}
              onClick={() => patchAssignment({ status: "closed" }, "Đã đóng bài giao")}
            >
              <Lock className="h-4 w-4" />
              Đóng nhận bài
            </Button>
          ) : null}
          {!assignment.resultsReleased ? (
            <Button
              variant="accent"
              disabled={updating}
              onClick={() =>
                patchAssignment(
                  { resultsReleased: true },
                  "Đã công bố kết quả và đáp án cho học sinh"
                )
              }
            >
              <CheckCircle2 className="h-4 w-4" />
              Công bố kết quả
            </Button>
          ) : (
            <Badge variant="success" className="h-9 px-3">
              Đã công bố kết quả
            </Badge>
          )}
          <Button
            variant="outline"
            disabled={updating}
            onClick={() =>
              patchAssignment(
                { allowResubmission: !assignment.allowResubmission },
                assignment.allowResubmission ? "Đã tắt nộp lại" : "Đã cho phép học sinh nộp lại"
              )
            }
          >
            {assignment.allowResubmission ? "Đang bật nộp lại" : "Cho phép nộp lại"}
          </Button>
          <Button variant="outline" asChild>
            <Link
              href={
                classSlug
                  ? `/teacher/classes/${classSlug}/assignments/${assignment.id}/monitor`
                  : `/teacher/assignments/${assignment.id}/monitor`
              }
            >
              Giám sát trực tiếp
            </Link>
          </Button>
          <Button
            variant="outline"
            disabled={updating}
            onClick={() =>
              patchAssignment(
                { allowResubmission: !assignment.allowResubmission },
                assignment.allowResubmission ? "Đã tắt nộp lại" : "Đã cho phép học sinh nộp lại"
              )
            }
          >
            {assignment.allowResubmission ? "Đang bật nộp lại" : "Cho phép nộp lại"}
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/teacher/results/${assignment.id}`}>
              <BarChart3 className="h-4 w-4" />
              Thống kê
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Theo dõi tiến độ học sinh</CardTitle>
          <CardDescription>
            Tiến độ trực tiếp và điểm số mới nhất của tất cả học sinh được giao bài.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            data={studentStatuses}
            columns={columns}
            keyExtractor={(row) => row.studentId}
            emptyState={
              <EmptyState
                icon={CheckCircle2}
                title="Chưa có học sinh nào được giao"
                description="Không tìm thấy học sinh đang hoạt động trong các lớp được chọn cho bài giao này."
              />
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
