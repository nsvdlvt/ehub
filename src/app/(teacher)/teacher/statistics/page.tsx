import Link from "next/link";
import { BarChart3, FileText, TrendingUp } from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { DashboardCard } from "@/components/shared/dashboard-card";

export default async function TeacherStatisticsHubPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: exams }, { data: assignments }] = await Promise.all([
    supabase
      .from("exams")
      .select("id, title, status, total_points, subject:subjects(name)")
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .eq("is_archived", false)
      .order("updated_at", { ascending: false }),
    supabase
      .from("assignments")
      .select("id, title, exam_id, status")
      .eq("school_id", schoolId)
      .eq("teacher_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  const assignmentIds = (assignments ?? []).map((a) => a.id);
  const { data: attempts } =
    assignmentIds.length > 0
      ? await supabase
          .from("exam_attempts")
          .select("id, assignment_id, total_score, max_score, status")
          .in("assignment_id", assignmentIds)
          .in("status", ["submitted", "auto_submitted", "graded"])
      : { data: [] };

  const totalSubmissions = (attempts ?? []).length;
  const avgPct =
    totalSubmissions > 0
      ? Math.round(
          (attempts ?? []).reduce((sum, a) => {
            const max = Number(a.max_score ?? 0);
            return sum + (max > 0 ? (Number(a.total_score ?? 0) / max) * 100 : 0);
          }, 0) / totalSubmissions
        )
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Thống kê & Phân tích</h1>
        <p className="text-sm text-muted-foreground">
          Theo dõi độ chính xác bài làm, phân bố điểm và tỷ lệ hoàn thành bài giao trên các lớp của bạn.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <DashboardCard
          title="Đề thi đang theo dõi"
          value={exams?.length ?? 0}
          subtitle="Đề thi đang hoạt động"
          icon={FileText}
          tone="primary"
        />
        <DashboardCard
          title="Tổng lượt nộp bài"
          value={totalSubmissions}
          subtitle="Trên tất cả bài giao"
          icon={BarChart3}
          tone="accent"
        />
        <DashboardCard
          title="Điểm trung bình chung"
          value={`${avgPct}%`}
          subtitle="Tỷ lệ phần trăm trên các lượt làm"
          icon={TrendingUp}
          tone="violet"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Báo cáo thống kê đề thi</CardTitle>
          <CardDescription>
            Xem tỷ lệ đúng từng câu, phân bố điểm và xuất file Excel/CSV cho từng đề thi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!exams || exams.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="Chưa có đề thi nào"
              description="Tạo và giao một đề thi để xem phân tích chi tiết."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {exams.map((exam) => {
                const subj = Array.isArray(exam.subject) ? exam.subject[0] : exam.subject;
                const linkedAssignments = (assignments ?? []).filter(
                  (a) => a.exam_id === exam.id
                );
                const linkedIds = new Set(linkedAssignments.map((a) => a.id));
                const subCount = (attempts ?? []).filter((att) =>
                  linkedIds.has(att.assignment_id)
                ).length;

                return (
                  <div
                    key={exam.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{exam.title}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                        {subj?.name ? <Badge variant="outline">{subj.name}</Badge> : null}
                        <Badge variant="secondary">{linkedAssignments.length} bài giao</Badge>
                        <Badge variant="secondary">{subCount} lượt nộp</Badge>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teacher/exams/${exam.id}/statistics`}>
                        <BarChart3 className="h-3.5 w-3.5" />
                        Xem thống kê
                      </Link>
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
