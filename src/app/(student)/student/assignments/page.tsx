import Link from "next/link";
import { ClipboardList, Clock } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";

const STATUS_LABELS: Record<string, string> = {
  not_started: "Chưa làm",
  in_progress: "Đang làm",
  submitted: "Đã nộp",
  graded: "Đã chấm",
};

export default async function StudentAssignmentsPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();

  const [{ data: assignments }, { data: statuses }] = await Promise.all([
    supabase
      .from("assignments")
      .select(
        "id, class_id, assignment_kind, title, duration_minutes, starts_at, due_at, max_attempts, status, class:classes(name, code), exam:exams(title, subject:subjects(name)), teacher:profiles!assignments_teacher_id_fkey(full_name)"
      )
      .eq("school_id", user.schoolId!)
      .in("status", ["published", "closed"])
      .order("due_at", { ascending: true, nullsFirst: false }),
    supabase
      .from("assignment_student_status")
      .select("assignment_id, status, attempts_used")
      .eq("student_id", user.id),
  ]);

  const statusMap = new Map(
    (statuses ?? []).map((s) => [s.assignment_id, s])
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Bài thi của tôi</h1>
        <p className="text-sm text-muted-foreground">
          Xem hướng dẫn, số lượt làm bài và bắt đầu các bài thi được giao.
        </p>
      </div>

      {!assignments || assignments.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Chưa có bài thi nào được giao"
          description="Hiện chưa có bài thi nào được phát hành cho lớp của bạn."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assignments.map((item) => {
            const examObj = Array.isArray(item.exam) ? item.exam[0] : item.exam;
            const subjObj = Array.isArray(examObj?.subject)
              ? examObj.subject[0]
              : examObj?.subject;
            const teacherObj = Array.isArray(item.teacher)
              ? item.teacher[0]
              : item.teacher;
            const clsObj = Array.isArray(item.class) ? item.class[0] : item.class;
            const classSlug = clsObj?.code ?? item.class_id;
            const st = statusMap.get(item.id);
            const targetHref = classSlug
              ? `/student/classes/${classSlug}/${
                  item.assignment_kind === "exam" ? "exams" : "assignments"
                }/${item.id}`
              : `/student/assignments/${item.id}`;

            return (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap gap-1.5 mb-1">
                        {clsObj?.name ? (
                          <Badge variant="outline">Lớp {clsObj.name}</Badge>
                        ) : null}
                        <Badge variant="outline">
                          {item.assignment_kind === "exam" ? "Kiểm tra" : "Bài tập"}
                        </Badge>
                      </div>
                      <CardTitle>{item.title}</CardTitle>
                      <CardDescription className="mt-1">
                        {subjObj?.name ? `${subjObj.name} • ` : ""}
                        Giáo viên: {teacherObj?.full_name || "Giáo viên"}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        st?.status === "graded"
                          ? "success"
                          : st?.status === "in_progress"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {STATUS_LABELS[st?.status ?? "not_started"] ?? "Chưa làm"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="outline" className="gap-1">
                      <Clock className="h-3 w-3" />
                      {item.duration_minutes} phút
                    </Badge>
                    <Badge variant="outline">
                      Số lượt: {st?.attempts_used ?? 0} / {item.max_attempts}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Mở lúc: {formatDateTime(item.starts_at)} • Hạn nộp:{" "}
                    {formatDateTime(item.due_at)}
                  </p>
                  <Button className="w-full" asChild>
                    <Link href={targetHref}>
                      {st?.status === "in_progress" ? "Tiếp tục làm bài" : "Mở trong lớp"}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
