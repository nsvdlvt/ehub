import Link from "next/link";
import { ClipboardList, Clock } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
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

export default async function StudentClassAssignmentsPage({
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

  const [{ data: assignments }, { data: statuses }] = await Promise.all([
    supabase
      .from("assignments")
      .select(
        "id, title, assignment_kind, duration_minutes, starts_at, due_at, max_attempts, status, exam:exams(title, subject:subjects(name)), teacher:profiles!assignments_teacher_id_fkey(full_name)"
      )
      .eq("class_id", classId)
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
        <h1 className="text-2xl font-bold tracking-tight">Bài tập lớp {meta.name}</h1>
        <p className="text-sm text-muted-foreground">
          Danh sách bài tập được giao riêng trong lớp {meta.name}.
        </p>
      </div>

      {!assignments || assignments.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Lớp chưa có bài tập nào"
          description="Hiện chưa có bài tập nào được phát hành trong lớp học này."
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
            const st = statusMap.get(item.id);
            const detailHref = `/student/classes/${classCode}/assignments/${item.id}`;

            return (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{item.title}</CardTitle>
                      <CardDescription className="mt-1">
                        {subjObj?.name ? `${subjObj.name} • ` : ""}
                        GV: {teacherObj?.full_name || "Giáo viên"}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        st?.status === "graded" || st?.status === "submitted"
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
                    <Badge variant="outline">
                      {item.assignment_kind === "exam" ? "Kiểm tra" : "Bài tập"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Mở: {formatDateTime(item.starts_at)} • Hạn nộp: {formatDateTime(item.due_at)}
                  </p>
                  <Button className="w-full" asChild>
                    <Link href={detailHref}>
                      {st?.status === "in_progress" ? "Tiếp tục làm bài" : "Xem & Làm bài"}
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
