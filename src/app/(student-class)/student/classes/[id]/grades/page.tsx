import Link from "next/link";
import { Award, CheckCircle2, ClipboardList, TrendingUp } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { canStudentViewScore } from "@/features/grading/visibility";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import type { ResultVisibilityMode } from "@/types/database";

export default async function StudentClassGradesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classParam } = await params;
  const user = await requireStudentUser();
  const [{ meta }, supabase] = await Promise.all([
    loadStudentClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const { data: classAssignments } = await supabase
    .from("assignments")
    .select("id, title, assignment_kind, due_at, result_visibility, student_result_permission, result_release_mode, result_release_at, results_released")
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .in("status", ["published", "closed"])
    .order("created_at", { ascending: false });

  const assignmentIds = (classAssignments ?? []).map((a) => a.id);

  const { data: attempts } =
    assignmentIds.length > 0
      ? await supabase
          .from("exam_attempts")
          .select("id, assignment_id, attempt_number, status, total_score, max_score, submitted_at")
          .eq("student_id", user.id)
          .in("assignment_id", assignmentIds)
          .in("status", ["submitted", "auto_submitted", "graded"])
          .order("submitted_at", { ascending: false })
      : { data: [] };

  const assignmentMap = new Map(
    (classAssignments ?? []).map((a) => [a.id, a])
  );

  const visibleScores = (attempts ?? []).filter((att) => {
    const a = assignmentMap.get(att.assignment_id);
    if (!a) return false;
    return canStudentViewScore({
      ...a, result_visibility: a.result_visibility as ResultVisibilityMode,
      results_released: Boolean(a.results_released),
      due_at: a.due_at,
    });
  });

  const completedAssignmentCount = new Set((attempts ?? []).map((a) => a.assignment_id)).size;
  const pctValues = visibleScores
    .filter((a) => Number(a.max_score ?? 0) > 0)
    .map((a) => (Number(a.total_score ?? 0) / Number(a.max_score ?? 0)) * 100);
  const avgPct =
    pctValues.length > 0
      ? Math.round(pctValues.reduce((s, x) => s + x, 0) / pctValues.length)
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Điểm số lớp {meta.name}</h1>
        <p className="text-sm text-muted-foreground">
          Bảng điểm cá nhân của bạn trong phạm vi lớp {meta.name}.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <DashboardCard
          title="Bài đã hoàn thành"
          value={`${completedAssignmentCount} / ${assignmentIds.length}`}
          subtitle="Trong lớp này"
          icon={CheckCircle2}
          tone="accent"
        />
        <DashboardCard
          title="Lượt đã nộp"
          value={attempts?.length ?? 0}
          subtitle="Tổng lượt làm đã ghi nhận"
          icon={ClipboardList}
          tone="primary"
        />
        <DashboardCard
          title="Điểm trung bình (%)"
          value={pctValues.length > 0 ? `${avgPct}%` : "—"}
          subtitle="Tính trên các bài đã công bố điểm"
          icon={TrendingUp}
          tone="violet"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Chi tiết điểm các lần làm bài</CardTitle>
          <CardDescription>
            Điểm số hiển thị theo chính sách công bố kết quả của từng bài tập / kiểm tra.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!attempts || attempts.length === 0 ? (
            <EmptyState
              icon={Award}
              title="Chưa có dữ liệu điểm trong lớp"
              description="Hãy hoàn thành bài tập hoặc bài kiểm tra trong lớp để xem kết quả tại đây."
            />
          ) : (
            attempts.map((att) => {
              const a = assignmentMap.get(att.assignment_id);
              const showScore = a
                ? canStudentViewScore({
                    ...a, result_visibility: a.result_visibility as ResultVisibilityMode,
                    results_released: Boolean(a.results_released),
                    due_at: a.due_at,
                  })
                : false;

              return (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm">{a?.title ?? "Bài làm"}</p>
                      <Badge variant="outline" className="text-[10px]">
                        {a?.assignment_kind === "exam" ? "Kiểm tra" : "Bài tập"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Lượt #{att.attempt_number} • Nộp lúc {formatDateTime(att.submitted_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {showScore ? (
                      <Badge variant="success" className="font-semibold">
                        {formatScore(Number(att.total_score ?? 0), Number(att.max_score ?? 0))}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Chờ công bố điểm</Badge>
                    )}
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/student/results/${att.id}`}>Xem chi tiết</Link>
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
