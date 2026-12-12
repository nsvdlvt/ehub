import Link from "next/link";
import {
  Award,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  PlayCircle,
} from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import { canStudentViewScore } from "@/features/grading/visibility";
import type { ResultVisibilityMode } from "@/types/database";

export default async function StudentDashboardPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: assignments }, { data: attempts }, { data: notifications }] =
    await Promise.all([
      supabase
        .from("assignments")
        .select(
          "id, class_id, assignment_kind, title, duration_minutes, starts_at, due_at, max_attempts, status, class:classes(name, code), exam:exams(title, subject:subjects(name))"
        )
        .eq("school_id", schoolId)
        .eq("status", "published")
        .order("due_at", { ascending: true, nullsFirst: false }),
      supabase
        .from("exam_attempts")
        .select(
          "id, assignment_id, status, total_score, max_score, submitted_at, expires_at, assignment:assignments(title, due_at, result_visibility, student_result_permission, result_release_mode, result_release_at, results_released)"
        )
        .eq("school_id", schoolId)
        .eq("student_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("user_notifications")
        .select("id, is_read, created_at, notification:notifications(title, body, link)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

  const inProgressAttempts = (attempts ?? []).filter((a) => a.status === "in_progress");
  const completedAttempts = (attempts ?? []).filter((a) => a.status !== "in_progress");

  const upcomingDeadlines = (assignments ?? []).filter(
    (a) => a.due_at && new Date(a.due_at) > new Date()
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Xin chào, {user.profile?.full_name || "Học sinh"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Theo dõi bài thi được giao, tiếp tục bài đang làm và xem kết quả đã công bố.
          </p>
        </div>
        <Button asChild>
          <Link href="/student/classes">Vào lớp học của tôi</Link>
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardCard
          title="Bài thi được giao"
          value={assignments?.length ?? 0}
          subtitle={`${upcomingDeadlines.length} bài sắp đến hạn`}
          icon={ClipboardList}
          tone="primary"
        />
        <DashboardCard
          title="Đang làm"
          value={inProgressAttempts.length}
          subtitle="Phiên thi đang diễn ra"
          icon={PlayCircle}
          tone="amber"
        />
        <DashboardCard
          title="Đã hoàn thành"
          value={completedAttempts.length}
          subtitle="Lượt đã nộp"
          icon={CheckCircle2}
          tone="accent"
        />
        <DashboardCard
          title="Thông báo chưa đọc"
          value={(notifications ?? []).filter((n) => !n.is_read).length}
          subtitle="Cập nhật gần đây"
          icon={Bell}
          tone="violet"
        />
      </div>

      {/* In-Progress Resume Banner */}
      {inProgressAttempts.length > 0 ? (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Đang có bài thi chưa hoàn thành</CardTitle>
              <CardDescription>
                Tiếp tục làm bài trước khi hết giờ. Các câu trả lời của bạn đã được lưu tự động.
              </CardDescription>
            </div>
            {inProgressAttempts.map((att) => {
              const aObj = Array.isArray(att.assignment)
                ? att.assignment[0]
                : att.assignment;
              return (
                <Button key={att.id} asChild>
                  <Link href={`/student/exam/${att.id}`}>
                    <PlayCircle className="h-4 w-4" />
                    Tiếp tục: {aObj?.title ?? "Bài thi"}
                  </Link>
                </Button>
              );
            })}
          </CardHeader>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Assigned Exams & Upcoming Deadlines */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Bài thi được giao</CardTitle>
              <CardDescription>Hạn nộp sắp tới và các bài kiểm tra khả dụng</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/assignments">Xem tất cả</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!assignments || assignments.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="Chưa có bài thi nào"
                description="Khi giáo viên giao bài kiểm tra cho lớp của bạn, bài thi sẽ hiển thị tại đây."
              />
            ) : (
              <div className="space-y-3">
                {assignments.slice(0, 5).map((item) => {
                  const examObj = Array.isArray(item.exam) ? item.exam[0] : item.exam;
                  const subjObj = Array.isArray(examObj?.subject)
                    ? examObj.subject[0]
                    : examObj?.subject;
                  const clsObj = Array.isArray(item.class) ? item.class[0] : item.class;
                  const classSlug = clsObj?.code ?? item.class_id;
                  const targetHref = classSlug
                    ? `/student/classes/${classSlug}/${
                        item.assignment_kind === "exam" ? "exams" : "assignments"
                      }/${item.id}`
                    : `/student/assignments/${item.id}`;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{item.title}</p>
                          {clsObj?.name ? (
                            <Badge variant="outline">{clsObj.name}</Badge>
                          ) : null}
                          {subjObj?.name ? (
                            <Badge variant="secondary">{subjObj.name}</Badge>
                          ) : null}
                        </div>
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Clock className="h-3.5 w-3.5" />
                          {item.duration_minutes} phút • Hạn nộp {formatDateTime(item.due_at)}
                        </p>
                      </div>
                      <Button size="sm" asChild>
                        <Link href={targetHref}>Mở</Link>
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Scores & Notifications */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Điểm gần đây</CardTitle>
              <CardDescription>Các bài kiểm tra đã hoàn thành</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {completedAttempts.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có bài thi nào hoàn thành.</p>
              ) : (
                completedAttempts.slice(0, 5).map((att) => {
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
                    <Link
                      key={att.id}
                      href={`/student/results/${att.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {aObj?.title ?? "Bài thi"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(att.submitted_at)}
                        </p>
                      </div>
                      <Badge variant={visible ? "success" : "secondary"}>
                        {visible
                          ? formatScore(Number(att.total_score), Number(att.max_score))
                          : "Chờ công bố"}
                      </Badge>
                    </Link>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Thông báo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {!notifications || notifications.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có thông báo nào.</p>
              ) : (
                notifications.map((row) => {
                  const n = Array.isArray(row.notification)
                    ? row.notification[0]
                    : row.notification;
                  return (
                    <div
                      key={row.id}
                      className="rounded-xl border border-border p-3 text-xs"
                    >
                      <p className="font-semibold flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 text-primary shrink-0" />
                        {n?.title ?? "Cập nhật"}
                      </p>
                      <p className="mt-1 text-muted-foreground">{n?.body}</p>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
