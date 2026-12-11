import Link from "next/link";
import {
  Clock,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderOpen,
  Megaphone,
  Pin,
  Users,
} from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";

export default async function StudentClassOverviewPage({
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
  const classCode = meta.code;
  const schoolId = user.schoolId!;

  const [
    { data: directory },
    { data: assignments },
    { data: statuses },
    { data: announcements },
    { data: materials },
  ] = await Promise.all([
    supabase.rpc("get_class_members_directory", { p_class_id: classId }),
    supabase
      .from("assignments")
      .select(
        "id, title, assignment_kind, duration_minutes, starts_at, due_at, status, created_at"
      )
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .in("status", ["published", "closed"])
      .order("created_at", { ascending: false }),
    supabase
      .from("assignment_student_status")
      .select("assignment_id, status")
      .eq("student_id", user.id),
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
      .select("id, title, description, material_type, file_name, external_url, created_at")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false })
      .limit(4),
  ]);

  const dir = (directory ?? { teachers: [], students: [] }) as {
    teachers: Array<{ id: string; full_name: string; subject_name: string | null }>;
    students: Array<{ id: string; full_name: string }>;
  };

  const statusMap = new Map(
    (statuses ?? []).map((s) => [s.assignment_id, s.status])
  );

  const now = new Date();
  const classItems = assignments ?? [];
  const latestAssignments = classItems.slice(0, 4);
  const dueSoonAssignments = classItems
    .filter((a) => {
      const st = statusMap.get(a.id) ?? "not_started";
      return (
        a.status === "published" &&
        !["submitted", "graded"].includes(st) &&
        a.due_at &&
        new Date(a.due_at) > now
      );
    })
    .sort((a, b) => new Date(a.due_at!).getTime() - new Date(b.due_at!).getTime())
    .slice(0, 4);
  const upcomingExams = classItems
    .filter(
      (a) =>
        a.assignment_kind === "exam" &&
        a.status === "published" &&
        (!a.due_at || new Date(a.due_at) > now)
    )
    .slice(0, 4);

  const statusLabels: Record<string, string> = {
    not_started: "Chưa làm",
    in_progress: "Đang làm",
    submitted: "Đã nộp",
    graded: "Đã chấm",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
            {dir.teachers.length > 0
              ? ` • GV: ${dir.teachers.map((t) => t.full_name).join(", ")}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/student/classes/${classCode}/members`}>
              <Users className="h-4 w-4" />
              Thành viên ({dir.students.length})
            </Link>
          </Button>
          <Button asChild>
            <Link href={`/student/classes/${classCode}/assignments`}>
              <ClipboardList className="h-4 w-4" />
              Làm bài tập
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Latest Assignments in this Class */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Bài tập mới nhất</CardTitle>
              <CardDescription>Bài tập mới giao trong lớp {meta.name}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/student/classes/${classCode}/assignments`}>Tất cả bài tập</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {latestAssignments.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="Chưa có bài tập nào"
                description="Khi giáo viên giao bài trong lớp này, bài tập sẽ xuất hiện tại đây."
              />
            ) : (
              latestAssignments.map((item) => {
                const st = statusMap.get(item.id) ?? "not_started";
                const href = `/student/classes/${classCode}/assignments/${item.id}`;
                return (
                  <Link
                    key={item.id}
                    href={href}
                    className="flex items-center justify-between rounded-xl border border-border p-3 transition-colors hover:bg-secondary/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.duration_minutes} phút • Hạn nộp: {formatDateTime(item.due_at)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        st === "graded" || st === "submitted"
                          ? "success"
                          : st === "in_progress"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {statusLabels[st] ?? "Chưa làm"}
                    </Badge>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Due Soon Assignments */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Bài tập sắp đến hạn</CardTitle>
            <CardDescription>Ưu tiên hoàn thành đúng thời hạn trong lớp</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dueSoonAssignments.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="Không có bài sắp đến hạn"
                description="Bạn đã hoàn thành các bài sắp hết hạn trong lớp này."
              />
            ) : (
              dueSoonAssignments.map((item) => (
                <Link
                  key={item.id}
                  href={`/student/classes/${classCode}/assignments/${item.id}`}
                  className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 transition-colors hover:bg-amber-500/10"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Hạn chót: {formatDateTime(item.due_at)}
                    </p>
                  </div>
                  <Button size="sm" variant="outline">
                    Làm ngay
                  </Button>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Upcoming Class Exams */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Bài kiểm tra sắp diễn ra</CardTitle>
              <CardDescription>Kỳ kiểm tra tính giờ của lớp</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/student/classes/${classCode}/assignments`}>Xem hết</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {upcomingExams.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="Chưa có lịch kiểm tra"
                description="Các bài kiểm tra sắp tới trong lớp sẽ hiển thị ở đây."
              />
            ) : (
              upcomingExams.map((ex) => (
                <Link
                  key={ex.id}
                  href={`/student/classes/${classCode}/assignments/${ex.id}`}
                  className="block rounded-xl border border-border p-3 transition-colors hover:bg-secondary/40"
                >
                  <p className="text-sm font-semibold">{ex.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ex.duration_minutes} phút • Mở: {formatDateTime(ex.starts_at)}
                  </p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* New Class Announcements */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Thông báo mới</CardTitle>
              <CardDescription>Từ giáo viên phụ trách</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/student/classes/${classCode}/announcements`}>Xem hết</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {!announcements || announcements.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="Chưa có thông báo mới"
                description="Thông báo của giáo viên lớp này sẽ xuất hiện tại đây."
              />
            ) : (
              announcements.map((ann) => (
                <div key={ann.id} className="rounded-xl border border-border p-3 space-y-1">
                  <div className="flex items-center gap-1.5">
                    {ann.is_pinned ? <Pin className="h-3.5 w-3.5 text-primary" /> : null}
                    <p className="truncate text-sm font-medium">{ann.title}</p>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{ann.content}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatDateTime(ann.created_at)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Shared Materials */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Tài liệu mới</CardTitle>
              <CardDescription>Học liệu được chia sẻ</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/student/classes/${classCode}/materials`}>Xem hết</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {!materials || materials.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                title="Chưa có tài liệu mới"
                description="Tài liệu học tập do giáo viên đăng sẽ hiển thị tại đây."
              />
            ) : (
              materials.map((mat) => (
                <div
                  key={mat.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{mat.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {mat.file_name || mat.external_url}
                    </p>
                  </div>
                  {mat.external_url ? (
                    <Button variant="outline" size="icon" asChild>
                      <a href={mat.external_url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
