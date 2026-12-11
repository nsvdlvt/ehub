import Link from "next/link";
import {
  CheckSquare,
  ClipboardList,
  Clock,
  FilePlus2,
  FileText,
  FileUp,
  GraduationCap,
  Plus,
  Users,
} from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";

export default async function TeacherDashboardPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [
    { data: teacherClasses },
    { data: exams },
    { data: assignments },
    { data: auditLogs },
  ] = await Promise.all([
    supabase
      .from("teacher_classes")
      .select("class_id, class:classes(id, name, code)")
      .eq("school_id", schoolId)
      .eq("teacher_id", user.id),
    supabase
      .from("exams")
      .select("id, title, status, total_points, updated_at")
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .eq("is_archived", false)
      .order("updated_at", { ascending: false }),
    supabase
      .from("assignments")
      .select("id, class_id, title, status, starts_at, due_at, duration_minutes, exam:exams(title), class:classes(name, code)")
      .eq("school_id", schoolId)
      .eq("teacher_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("audit_logs")
      .select("id, action, entity_type, created_at, metadata")
      .eq("school_id", schoolId)
      .eq("actor_id", user.id)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const classIds = (teacherClasses ?? []).map((tc) => tc.class_id);
  let totalStudents = 0;
  if (classIds.length > 0) {
    const { data: members } = await supabase
      .from("class_members")
      .select("student_id")
      .eq("school_id", schoolId)
      .eq("status", "active")
      .in("class_id", classIds);
    totalStudents = new Set((members ?? []).map((m) => m.student_id)).size;
  }

  const assignmentIds = (assignments ?? []).map((a) => a.id);
  let recentSubmissions: Array<{
    id: string;
    status: string;
    total_score: number;
    max_score: number;
    submitted_at: string | null;
    assignment_id: string;
    student: { full_name: string; email: string } | null;
    assignment: { title: string } | null;
  }> = [];

  if (assignmentIds.length > 0) {
    const { data: attempts } = await supabase
      .from("exam_attempts")
      .select(
        "id, status, total_score, max_score, submitted_at, assignment_id, student:profiles!exam_attempts_student_id_fkey(full_name, email), assignment:assignments(title)"
      )
      .eq("school_id", schoolId)
      .in("assignment_id", assignmentIds)
      .in("status", ["submitted", "auto_submitted", "graded"])
      .order("submitted_at", { ascending: false })
      .limit(6);

    recentSubmissions = (attempts ?? []).map((row) => ({
      id: row.id,
      status: row.status,
      total_score: Number(row.total_score ?? 0),
      max_score: Number(row.max_score ?? 0),
      submitted_at: row.submitted_at,
      assignment_id: row.assignment_id,
      student: Array.isArray(row.student) ? (row.student[0] ?? null) : row.student,
      assignment: Array.isArray(row.assignment)
        ? (row.assignment[0] ?? null)
        : row.assignment,
    }));
  }

  const upcomingAssignments = (assignments ?? [])
    .filter((a) => a.status === "published" && (!a.due_at || new Date(a.due_at) > new Date()))
    .slice(0, 5);

  const attemptStatusLabels: Record<string, string> = {
    submitted: "Đã nộp",
    auto_submitted: "Tự động nộp",
    graded: "Đã chấm",
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Chào mừng trở lại, {user.profile?.full_name || "Giáo viên"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Quản lý lớp học, đề thi, bài giao và chấm điểm học sinh tại một nơi.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" asChild>
            <Link href="/teacher/exams/import">
              <FileUp className="h-4 w-4" />
              Nhập tài liệu
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/teacher/exams/create">
              <FilePlus2 className="h-4 w-4" />
              Tạo đề thi
            </Link>
          </Button>
          <Button asChild>
            <Link href="/teacher/classes">
              <Users className="h-4 w-4" />
              Quản lý lớp học
            </Link>
          </Button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardCard
          title="Tổng số lớp học"
          value={classIds.length}
          subtitle="Lớp được phân công & đã tạo"
          icon={Users}
          tone="primary"
        />
        <DashboardCard
          title="Tổng số học sinh"
          value={totalStudents}
          subtitle="Đang hoạt động trong các lớp"
          icon={GraduationCap}
          tone="accent"
        />
        <DashboardCard
          title="Tổng số đề thi"
          value={exams?.length ?? 0}
          subtitle="Bản nháp & đề đã xuất bản"
          icon={FileText}
          tone="violet"
        />
        <DashboardCard
          title="Bài giao"
          value={assignments?.length ?? 0}
          subtitle={`${upcomingAssignments.length} đang mở hoặc sắp tới`}
          icon={ClipboardList}
          tone="amber"
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent Submissions */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Bài nộp gần đây</CardTitle>
              <CardDescription>
                Các lượt làm bài mới nhất sẵn sàng để xem lại hoặc chấm điểm
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/teacher/grading">Xem tất cả</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentSubmissions.length === 0 ? (
              <EmptyState
                icon={CheckSquare}
                title="Chưa có bài nộp nào"
                description="Khi học sinh nộp bài thi đã giao, các lượt làm bài sẽ xuất hiện tại đây để chấm điểm."
                action={
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/teacher/classes">Vào lớp để giao bài</Link>
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {recentSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {sub.student?.full_name || sub.student?.email || "Học sinh"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {sub.assignment?.title ?? "Bài giao"} •{" "}
                        {formatDateTime(sub.submitted_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Badge
                        variant={sub.status === "graded" ? "success" : "warning"}
                      >
                        {attemptStatusLabels[sub.status] ?? sub.status.replace("_", " ")}
                      </Badge>
                      <span className="text-sm font-semibold">
                        {formatScore(sub.total_score, sub.max_score)}
                      </span>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/teacher/grading/${sub.id}`}>Xem lại</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Upcoming Exams & Recent Activities */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Kỳ thi sắp tới</CardTitle>
              <CardDescription>Các bài giao đang mở</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {upcomingAssignments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Không có kỳ thi nào đang mở hoặc sắp diễn ra.
                </p>
              ) : (
                upcomingAssignments.map((item) => {
                  const clsObj = Array.isArray(item.class) ? item.class[0] : item.class;
                  const classSlug = clsObj?.code ?? item.class_id;
                  return (
                    <Link
                      key={item.id}
                      href={
                        classSlug
                          ? `/teacher/classes/${classSlug}/assignments/${item.id}`
                          : `/teacher/assignments/${item.id}`
                      }
                      className="block rounded-xl border border-border p-3 transition-colors hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <Badge variant="accent">{item.duration_minutes} phút</Badge>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" />
                        {clsObj?.name ? `${clsObj.name} • ` : ""}
                        Hạn nộp: {formatDateTime(item.due_at)}
                      </p>
                    </Link>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Hoạt động gần đây</CardTitle>
              <CardDescription>Nhật ký các thao tác gần đây của bạn</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {!auditLogs || auditLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có hoạt động nào được ghi nhận.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-2 text-xs"
                  >
                    <span className="font-medium capitalize">
                      {log.action.replace(".", " • ")}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {formatDateTime(log.created_at)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
