import Link from "next/link";
import { BarChart3, ClipboardList, Clock, Users } from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { RESULT_VISIBILITY_LABELS } from "@/constants/app";
import { formatDateTime } from "@/lib/utils/cn";
import type { ResultVisibilityMode } from "@/types/database";

export default async function TeacherAssignmentsPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const { data: assignments } = await supabase
    .from("assignments")
    .select(
      "id, class_id, assignment_kind, title, status, duration_minutes, max_attempts, starts_at, due_at, result_visibility, results_released, exam:exams(title), class:classes(id, name, code)"
    )
    .eq("school_id", schoolId)
    .eq("teacher_id", user.id)
    .order("created_at", { ascending: false });

  const statusLabels: Record<string, string> = {
    published: "Đã giao",
    closed: "Đã đóng",
    draft: "Bản nháp",
    archived: "Đã lưu trữ",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tổng hợp bài tập theo lớp</h1>
          <p className="text-sm text-muted-foreground">
            Xem tổng quan bài tập từ các lớp bạn phụ trách. Để giao bài mới, hãy chọn một lớp học cụ thể.
          </p>
        </div>
        <Button asChild>
          <Link href="/teacher/classes">
            <Users className="h-4 w-4" />
            Chọn lớp để tạo bài tập
          </Link>
        </Button>
      </div>

      {!assignments || assignments.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Chưa có bài tập nào"
          description="Hãy mở một lớp học và tạo bài tập trực tiếp bên trong không gian của lớp đó."
          action={
            <Button asChild>
              <Link href="/teacher/classes">
                <Users className="h-4 w-4" />
                Vào danh sách lớp học
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assignments.map((item) => {
            const examObj = Array.isArray(item.exam) ? item.exam[0] : item.exam;
            const clsObj = Array.isArray(item.class) ? item.class[0] : item.class;
            const classSlug = clsObj?.code ?? item.class_id;
            const detailHref = classSlug
              ? `/teacher/classes/${classSlug}/assignments/${item.id}`
              : `/teacher/assignments/${item.id}`;
            const monitorHref = classSlug
              ? `/teacher/classes/${classSlug}/assignments/${item.id}/monitor`
              : `/teacher/assignments/${item.id}/monitor`;
            return (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        {clsObj ? (
                          <Badge variant="outline">
                            Lớp {clsObj.name} ({clsObj.code})
                          </Badge>
                        ) : null}
                        <Badge variant="outline">
                          {item.assignment_kind === "exam" ? "Kiểm tra" : "Bài tập"}
                        </Badge>
                      </div>
                      <CardTitle>{item.title}</CardTitle>
                      <CardDescription className="mt-1">
                        Đề thi: {examObj?.title ?? "Đề thi liên kết"}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        item.status === "published"
                          ? "success"
                          : item.status === "closed"
                            ? "secondary"
                            : "warning"
                      }
                    >
                      {statusLabels[item.status] ?? item.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline" className="gap-1">
                      <Clock className="h-3 w-3" />
                      {item.duration_minutes} phút
                    </Badge>
                    <Badge variant="outline">Tối đa {item.max_attempts} lượt làm</Badge>
                    <Badge variant="secondary">
                      {RESULT_VISIBILITY_LABELS[item.result_visibility as ResultVisibilityMode]}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    <span>Bắt đầu: {formatDateTime(item.starts_at)}</span>
                    {" • "}
                    <span>Hạn nộp: {formatDateTime(item.due_at)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" asChild className="flex-1">
                      <Link href={monitorHref}>Giám sát</Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={detailHref}>Mở trong lớp</Link>
                    </Button>
                    <Button variant="secondary" size="sm" asChild>
                      <Link href={`/teacher/results/${item.id}`}>
                        <BarChart3 className="h-3.5 w-3.5" />
                        Thống kê
                      </Link>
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
