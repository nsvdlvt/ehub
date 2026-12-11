import { notFound, redirect } from "next/navigation";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AssignmentDetailClient,
  type StudentStatusRow,
} from "@/components/teacher/assignment-detail-client";

export default async function TeacherAssignmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireTeacherUser();
  if (!(await canAccessAssignment(user, id))) notFound();

  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const { data: assignment } = await supabase
    .from("assignments")
    .select(
      "id, class_id, title, status, results_released, duration_minutes, max_attempts, starts_at, due_at, class:classes(code), exam:exams(title, total_points)"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) notFound();
  if (assignment.class_id) {
    const clsObj = Array.isArray(assignment.class) ? assignment.class[0] : assignment.class;
    const classSlug = clsObj?.code ?? assignment.class_id;
    redirect(`/teacher/classes/${classSlug}/assignments/${assignment.id}`);
  }

  const { data: statuses } = await supabase
    .from("assignment_student_status")
    .select(
      "student_id, status, attempts_used, best_score, latest_attempt_id, last_activity_at, student:profiles!assignment_student_status_student_id_fkey(full_name, email)"
    )
    .eq("assignment_id", id)
    .order("last_activity_at", { ascending: false, nullsFirst: false });

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
  const maxScore = Number(examObj?.total_points ?? 0);

  const studentStatuses: StudentStatusRow[] = (statuses ?? []).map((row) => {
    const stu = Array.isArray(row.student) ? row.student[0] : row.student;
    return {
      studentId: row.student_id,
      fullName: stu?.full_name || "Học sinh",
      email: stu?.email || "",
      status: row.status,
      attemptsUsed: row.attempts_used,
      bestScore: row.best_score !== null ? Number(row.best_score) : null,
      maxScore,
      latestAttemptId: row.latest_attempt_id,
      lastActivityAt: row.last_activity_at,
    };
  });

  return (
    <AssignmentDetailClient
      assignment={{
        id: assignment.id,
        title: assignment.title,
        examTitle: examObj?.title ?? "Đề thi",
        status: assignment.status,
        resultsReleased: Boolean(assignment.results_released),
        durationMinutes: assignment.duration_minutes,
        maxAttempts: assignment.max_attempts,
        startsAt: assignment.starts_at,
        dueAt: assignment.due_at,
      }}
      studentStatuses={studentStatuses}
    />
  );
}
