import Link from "next/link";
import { Award } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { canStudentViewScore } from "@/features/grading/visibility";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import type { ResultVisibilityMode } from "@/types/database";

const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  submitted: "Đã nộp",
  auto_submitted: "Tự động nộp",
  graded: "Đã chấm",
};

export default async function StudentResultsListPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();

  const { data: attempts } = await supabase
    .from("exam_attempts")
    .select(
      "id, attempt_number, status, total_score, max_score, submitted_at, assignment:assignments(title, due_at, result_visibility, student_result_permission, result_release_mode, result_release_at, results_released)"
    )
    .eq("school_id", user.schoolId!)
    .eq("student_id", user.id)
    .in("status", ["submitted", "auto_submitted", "graded"])
    .order("submitted_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Kết quả của tôi</h1>
        <p className="text-sm text-muted-foreground">
          Xem điểm số, nhận xét của giáo viên và đáp án khi được công bố.
        </p>
      </div>

      {!attempts || attempts.length === 0 ? (
        <EmptyState
          icon={Award}
          title="Chưa có bài nộp nào"
          description="Kết quả sẽ hiển thị tại đây sau khi bạn hoàn thành một bài thi được giao."
          action={
            <Button asChild>
              <Link href="/student/assignments">Xem bài thi</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3">
          {attempts.map((att) => {
            const aObj = Array.isArray(att.assignment)
              ? att.assignment[0]
              : att.assignment;
            const visible = aObj
              ? canStudentViewScore({
                  ...aObj, result_visibility: aObj.result_visibility as ResultVisibilityMode,
                  results_released: Boolean(aObj.results_released),
                  due_at: aObj.due_at,
                })
              : false;

            return (
              <Card key={att.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div>
                    <p className="font-semibold">{aObj?.title ?? "Bài thi"}</p>
                    <p className="text-xs text-muted-foreground">
                      Lượt #{att.attempt_number} • Đã nộp{" "}
                      {formatDateTime(att.submitted_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <Badge
                      variant={att.status === "graded" ? "success" : "warning"}
                    >
                      {ATTEMPT_STATUS_LABELS[att.status] ?? att.status}
                    </Badge>
                    <span className="text-sm font-bold">
                      {visible
                        ? formatScore(Number(att.total_score), Number(att.max_score))
                        : "Chờ công bố điểm"}
                    </span>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/student/results/${att.id}`}>Chi tiết</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
