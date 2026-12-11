import Link from "next/link";
import {
  BarChart3,
  CheckSquare,
  ClipboardList,
  Clock,
  FolderOpen,
  Megaphone,
  Plus,
  Settings,
  UserPlus,
  Users,
} from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";

export default async function TeacherClassOverviewPage({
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
  const classCode = meta.code;
  const schoolId = user.schoolId!;

  const [
    { count: studentCount },
    { data: assignments },
    { data: announcements },
    { count: materialsCount },
  ] = await Promise.all([
    supabase
      .from("class_members")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
    supabase
      .from("assignments")
      .select(
        "id, title, assignment_kind, status, duration_minutes, due_at, created_at, exam:exams(title)"
      )
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false }),
    supabase
      .from("class_announcements")
      .select("id, title, content, is_pinned, created_at")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("class_materials")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId)
      .eq("school_id", schoolId),
  ]);

  const assignmentIds = (assignments ?? []).map((a) => a.id);
  const { data: recentAttempts } =
    assignmentIds.length > 0
      ? await supabase
          .from("exam_attempts")
          .select(
            "id, status, total_score, max_score, submitted_at, assignment_id, student:profiles!exam_attempts_student_id_fkey(full_name), assignment:assignments(title)"
          )
          .in("assignment_id", assignmentIds)
          .in("status", ["submitted", "auto_submitted", "graded"])
          .order("submitted_at", { ascending: false })
          .limit(6)
      : { data: [] };

  const pendingGrading = (recentAttempts ?? []).filter(
    (a) => a.status === "submitted" || a.status === "auto_submitted"
  ).length;

  const statusLabels: Record<string, string> = {
    published: "Đang mở",
    draft: "Bản nháp",
    closed: "Đã đóng",
    archived: "Lưu trữ",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{meta.name}</h1>
            <Badge variant="outline" className="font-mono">
              {meta.code}
            </Badge>
            <Badge variant="secondary">{meta.schoolYearName}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {meta.sidebar.subjectLabel}
            {meta.room ? ` • Phòng ${meta.room}` : ""}
            {meta.description ? ` — ${meta.description}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/teacher/classes/${classCode}/students`}>
              <UserPlus className="h-4 w-4" />
              Học sinh
            </Link>
          </Button>
          <Button asChild>
            <Link href={`/teacher/classes/${classCode}/assignments/create`}>
              <Plus className="h-4 w-4" />
              Tạo bài tập
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardCard
          title="Học sinh trong lớp"
          value={studentCount ?? 0}
          subtitle="Đang theo học"
          icon={Users}
          tone="primary"
        />
        <DashboardCard
          title="Bài tập & Kiểm tra"
          value={assignments?.length ?? 0}
          subtitle={`${(assignments ?? []).filter((a) => a.status === "published").length} bài đang mở`}
          icon={ClipboardList}
          tone="accent"
        />
        <DashboardCard
          title="Bài nộp chờ chấm"
          value={pendingGrading}
          subtitle="Cần xem và chấm điểm"
          icon={CheckSquare}
          tone="amber"
        />
        <DashboardCard
          title="Tài liệu học tập"
          value={materialsCount ?? 0}
          subtitle={`${announcements?.length ?? 0} thông báo gần đây`}
          icon={FolderOpen}
          tone="violet"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Bài tập &amp; Kiểm tra gần đây</CardTitle>
              <CardDescription>Chỉ hiển thị bài thuộc lớp {meta.name}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/teacher/classes/${classCode}/assignments`}>Xem tất cả</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {!assignments || assignments.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="Lớp chưa có bài tập nào"
                description="Hãy tạo bài tập hoặc bài kiểm tra trực tiếp trong lớp học này."
                action={
                  <Button asChild size="sm">
                    <Link href={`/teacher/classes/${classCode}/assignments/create`}>Tạo bài tập</Link>
                  </Button>
                }
              />
            ) : (
              assignments.slice(0, 5).map((item) => {
                const examObj = Array.isArray(item.exam) ? item.exam[0] : item.exam;
                return (
                  <Link
                    key={item.id}
                    href={`/teacher/classes/${classCode}/assignments/${item.id}`}
                    className="flex items-center justify-between rounded-xl border border-border p-3 transition-colors hover:bg-secondary/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <Badge variant="outline" className="text-[10px]">
                          {item.assignment_kind === "exam" ? "Kiểm tra" : "Bài tập"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {examObj?.title ?? "Đề thi"} • Hạn nộp: {formatDateTime(item.due_at)}
                      </p>
                    </div>
                    <Badge variant={item.status === "published" ? "success" : "secondary"}>
                      {statusLabels[item.status] ?? item.status}
                    </Badge>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Bài nộp gần đây trong lớp</CardTitle>
              <CardDescription>Nhấn vào bài nộp để chấm điểm chi tiết</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/teacher/classes/${classCode}/statistics`}>
                <BarChart3 className="h-4 w-4" />
                Thống kê lớp
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {!recentAttempts || recentAttempts.length === 0 ? (
              <EmptyState
                icon={CheckSquare}
                title="Chưa có bài nộp nào"
                description="Bài nộp của học sinh lớp này sẽ hiển thị tại đây."
              />
            ) : (
              recentAttempts.map((att) => {
                const stu = Array.isArray(att.student) ? att.student[0] : att.student;
                const aObj = Array.isArray(att.assignment)
                  ? att.assignment[0]
                  : att.assignment;
                return (
                  <Link
                    key={att.id}
                    href={`/teacher/grading/${att.id}`}
                    className="flex items-center justify-between rounded-xl border border-border p-3 transition-colors hover:bg-secondary/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {stu?.full_name || "Học sinh"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {aObj?.title ?? "Bài tập"} • {formatDateTime(att.submitted_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        {formatScore(Number(att.total_score ?? 0), Number(att.max_score ?? 0))}
                      </span>
                      <Badge variant={att.status === "graded" ? "success" : "warning"}>
                        {att.status === "graded" ? "Đã chấm" : "Chờ chấm"}
                      </Badge>
                    </div>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Thông báo mới nhất</CardTitle>
              <CardDescription>Tin tức nội bộ lớp {meta.name}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/teacher/classes/${classCode}/announcements`}>Quản lý thông báo</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {!announcements || announcements.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="Chưa có thông báo"
                description="Đăng thông báo nhắc lịch học hoặc kiểm tra cho học sinh lớp này."
                action={
                  <Button asChild size="sm">
                    <Link href={`/teacher/classes/${classCode}/announcements`}>Đăng thông báo</Link>
                  </Button>
                }
              />
            ) : (
              announcements.map((ann) => (
                <div key={ann.id} className="rounded-xl border border-border p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{ann.title}</p>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(ann.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {ann.content}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lối tắt lớp học</CardTitle>
            <CardDescription>Truy cập nhanh các khu vực trong lớp</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href={`/teacher/classes/${classCode}/materials`}>
                <FolderOpen className="h-4 w-4" />
                Tài liệu lớp ({materialsCount ?? 0})
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href={`/teacher/classes/${classCode}/statistics`}>
                <BarChart3 className="h-4 w-4" />
                Thống kê kết quả lớp
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href={`/teacher/classes/${classCode}/settings`}>
                <Settings className="h-4 w-4" />
                Cài đặt &amp; Mã mời lớp
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
