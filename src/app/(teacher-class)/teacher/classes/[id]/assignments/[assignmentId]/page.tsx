import { notFound } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAfterDeadline } from "@/features/grading/visibility";
import {
  AssignmentDetailClient,
  type StudentStatusRow,
} from "@/components/teacher/assignment-detail-client";

export default async function TeacherClassAssignmentDetailPage({
  params,
}: {
  params: Promise<{ id: string; assignmentId: string }>;
}) {
  const { id: classParam, assignmentId } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const { data: assignment } = await supabase
    .from("assignments")
    .select(
      "id, class_id, title, assignment_mode, status, results_released, allow_resubmission, duration_minutes, max_attempts, starts_at, due_at, exam:exams(title, total_points)"
    )
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) notFound();

  const [{ data: statuses }, { data: attempts }, { data: subFiles }] = await Promise.all([
    supabase
      .from("assignment_student_status")
      .select(
        "student_id, status, attempts_used, best_score, latest_attempt_id, last_activity_at, student:profiles!assignment_student_status_student_id_fkey(full_name, email)"
      )
      .eq("assignment_id", assignmentId)
      .order("last_activity_at", { ascending: false, nullsFirst: false }),
    supabase
      .from("exam_attempts")
      .select("id, student_id, started_at, submitted_at, student_note")
      .eq("assignment_id", assignmentId),
    supabase
      .from("submission_files")
      .select("attempt_id")
      .eq("assignment_id", assignmentId),
  ]);

  const attemptById = new Map((attempts ?? []).map((a) => [a.id, a]));
  const fileCountByAttempt = new Map<string, number>();
  for (const sf of subFiles ?? []) {
    fileCountByAttempt.set(sf.attempt_id, (fileCountByAttempt.get(sf.attempt_id) ?? 0) + 1);
  }

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
  const maxScore = Number(examObj?.total_points ?? 10);
  const pastDue = isAfterDeadline(assignment.due_at);

  const studentStatuses: StudentStatusRow[] = (statuses ?? []).map((row) => {
    const stu = Array.isArray(row.student) ? row.student[0] : row.student;
    const att = row.latest_attempt_id ? attemptById.get(row.latest_attempt_id) : null;
    const displayStatus =
      (row.status === "not_started" || row.status === "in_progress") && pastDue
        ? "overdue"
        : row.status;

    return {
      studentId: row.student_id,
      fullName: stu?.full_name || "Học sinh",
      email: stu?.email || "",
      status: displayStatus,
      attemptsUsed: row.attempts_used,
      bestScore: row.best_score !== null ? Number(row.best_score) : null,
      maxScore,
      latestAttemptId: row.latest_attempt_id,
      startedAt: att?.started_at ?? null,
      submittedAt: att?.submitted_at ?? null,
      fileCount: row.latest_attempt_id ? (fileCountByAttempt.get(row.latest_attempt_id) ?? 0) : 0,
      studentNote: att?.student_note ?? null,
      lastActivityAt: row.last_activity_at,
    };
  });

  return (
    <AssignmentDetailClient
      classId={classId}
      classCode={meta.code}
      assignment={{
        id: assignment.id,
        title: assignment.title,
        examTitle:
          examObj?.title ??
          (assignment.assignment_mode === "original_document"
            ? "Giữ nguyên file gốc"
            : "Bài tập lớp"),
        status: assignment.status,
        resultsReleased: Boolean(assignment.results_released),
        allowResubmission: Boolean(assignment.allow_resubmission),
        durationMinutes: assignment.duration_minutes,
        maxAttempts: assignment.max_attempts,
        startsAt: assignment.starts_at,
        dueAt: assignment.due_at,
      }}
      studentStatuses={studentStatuses}
    />
  );
}
