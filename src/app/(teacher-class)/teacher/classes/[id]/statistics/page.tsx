import Link from "next/link";
import { Award, BarChart3, CheckCircle2, TrendingUp, Users } from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { computeAssignmentAnalytics } from "@/features/analytics/metrics";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";

export default async function TeacherClassStatisticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classParam } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const [{ count: studentCount }, { data: classAssignments }] = await Promise.all([
    supabase
      .from("class_members")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
    supabase
      .from("assignments")
      .select("id, title, assignment_kind, status, due_at")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false }),
  ]);

  const assignmentIds = (classAssignments ?? []).map((a) => a.id);
  const { data: attempts } =
    assignmentIds.length > 0
      ? await supabase
          .from("exam_attempts")
          .select("id, assignment_id, student_id, total_score, max_score, status")
          .in("assignment_id", assignmentIds)
          .in("status", ["submitted", "auto_submitted", "graded"])
      : { data: [] };

  const stats = computeAssignmentAnalytics(
    (attempts ?? []).map((a) => ({
      totalScore: Number(a.total_score ?? 0),
      maxScore: Number(a.max_score ?? 0),
    })),
    Math.max(1, (studentCount ?? 0) * Math.max(1, assignmentIds.length))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Thống kê lớp {meta.name}</h1>
        <p className="text-sm text-muted-foreground">
          Tổng hợp kết quả học tập, tỷ lệ hoàn thành và phổ điểm chỉ trong phạm vi lớp {meta.name}.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardCard
          title="Sĩ số lớp"
          value={studentCount ?? 0}
          subtitle="Học sinh đang hoạt động"
          icon={Users}
          tone="primary"
        />
        <DashboardCard
          title="Lượt đã nộp"
          value={attempts?.length ?? 0}
          subtitle={`Trên ${assignmentIds.length} bài tập/kiểm tra`}
          icon={CheckCircle2}
          tone="accent"
        />
        <DashboardCard
          title="Điểm trung bình (%)"
          value={`${stats.averageScore}%`}
          subtitle="Tính trên tất cả bài đã nộp"
          icon={TrendingUp}
          tone="violet"
        />
        <DashboardCard
          title="Điểm cao nhất (%)"
          value={`${stats.highestScore}%`}
          subtitle={`Thấp nhất: ${stats.lowestScore}%`}
          icon={Award}
          tone="amber"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Phổ điểm của lớp</CardTitle>
          <CardDescription>
            Phân bố kết quả theo 4 mức đạt của học sinh trong lớp {meta.name}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-4">
            {stats.distribution.map((bucket) => (
              <div
                key={bucket.bucket}
                className="rounded-xl border border-border bg-muted/30 p-4 text-center"
              >
                <p className="text-xs font-medium text-muted-foreground">{bucket.bucket}</p>
                <p className="mt-1 text-2xl font-bold">{bucket.count}</p>
                <p className="text-[11px] text-muted-foreground">lượt bài</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Chi tiết theo từng bài tập &amp; kiểm tra</CardTitle>
          <CardDescription>
            Nhấn vào từng bài để xem thống kê chi tiết từng câu hỏi và xuất CSV.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!classAssignments || classAssignments.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="Chưa có dữ liệu bài tập trong lớp"
              description="Khi giao bài cho lớp và học sinh nộp bài, biểu đồ thống kê sẽ hiển thị tại đây."
            />
          ) : (
            classAssignments.map((item) => {
              const itemAttempts = (attempts ?? []).filter(
                (a) => a.assignment_id === item.id
              );
              const itemStats = computeAssignmentAnalytics(
                itemAttempts.map((a) => ({
                  totalScore: Number(a.total_score ?? 0),
                  maxScore: Number(a.max_score ?? 0),
                })),
                Math.max(1, studentCount ?? 1)
              );

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm">{item.title}</p>
                      <Badge variant="outline">
                        {item.assignment_kind === "exam" ? "Kiểm tra" : "Bài tập"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {itemAttempts.length} bài nộp • TB: {itemStats.averageScore}% • Hạn nộp:{" "}
                      {formatDateTime(item.due_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/teacher/classes/${meta.code}/assignments/${item.id}/monitor`}>
                        Theo dõi
                      </Link>
                    </Button>
                    <Button size="sm" asChild>
                      <Link href={`/teacher/results/${item.id}`}>Báo cáo chi tiết</Link>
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
