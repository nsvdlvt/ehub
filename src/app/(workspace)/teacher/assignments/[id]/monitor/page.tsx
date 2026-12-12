import { notFound, redirect } from "next/navigation";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAfterDeadline } from "@/features/grading/visibility";
import {
  AssignmentMonitorClient,
  type MonitorStudentRow,
} from "@/components/teacher/assignment-monitor-client";

export default async function TeacherAssignmentMonitorPage({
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
      "id, class_id, title, due_at, duration_minutes, fullscreen_monitoring, monitoring_throttle_seconds, class:classes(code), exam:exams(total_points)"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) notFound();

  const clsObj = Array.isArray(assignment.class) ? assignment.class[0] : assignment.class;
  if (clsObj?.code) {
    redirect(`/teacher/classes/${clsObj.code}/assignments/${assignment.id}/monitor`);
  }

  const [{ data: statuses }, { data: attempts }] = await Promise.all([
    supabase
      .from("assignment_student_status")
      .select(
        "student_id, status, official_score, best_score, latest_attempt_id, student:profiles!assignment_student_status_student_id_fkey(full_name, email, avatar_url)"
      )
      .eq("assignment_id", id),
    supabase
      .from("exam_attempts")
      .select(
        "id, student_id, attempt_number, status, started_at, submitted_at, duration_seconds, focus_loss_count, fullscreen_exit_count, last_heartbeat_at, last_monitoring_event_at, last_monitoring_event_type, teacher_feedback"
      )
      .eq("assignment_id", id)
      .order("created_at", { ascending: false }),
  ]);

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
  const maxScore = Number(examObj?.total_points ?? 0);
  const isPastDue = isAfterDeadline(assignment.due_at);

  const attemptMap = new Map<string, NonNullable<typeof attempts>[number]>();
  for (const att of attempts ?? []) {
    if (!attemptMap.has(att.id)) {
      attemptMap.set(att.id, att);
    }
  }

  const rows: MonitorStudentRow[] = (statuses ?? []).map((s) => {
    const stu = Array.isArray(s.student) ? s.student[0] : s.student;
    const att = s.latest_attempt_id ? attemptMap.get(s.latest_attempt_id) : undefined;
    const effectiveRawStatus = att?.status ?? s.status;
    let displayStatus: MonitorStudentRow["displayStatus"] =
      effectiveRawStatus as MonitorStudentRow["displayStatus"];

    if ((effectiveRawStatus === "not_started" || effectiveRawStatus === "in_progress") && isPastDue) {
      displayStatus = "overdue";
    }

    const canViewSubmission =
      Boolean(att?.id) &&
      (effectiveRawStatus === "submitted" ||
        effectiveRawStatus === "grading" ||
        effectiveRawStatus === "graded");

    return {
      studentId: s.student_id,
      fullName: stu?.full_name || "Học sinh",
      email: stu?.email || "",
      avatarUrl: stu?.avatar_url ?? null,
      rawStatus: effectiveRawStatus,
      displayStatus,
      isLateSubmission: Boolean(
        att?.submitted_at &&
          assignment.due_at &&
          new Date(att.submitted_at) > new Date(assignment.due_at)
      ),
      startedAt: att?.started_at ?? null,
      submittedAt: canViewSubmission ? att?.submitted_at ?? null : null,
      durationSeconds: att?.duration_seconds ?? null,
      attemptNumber: att?.attempt_number ?? 0,
      bestScore: canViewSubmission
        ? s.official_score !== null && s.official_score !== undefined
          ? Number(s.official_score)
          : s.best_score !== null
          ? Number(s.best_score)
          : null
        : null,
      maxScore,
      latestAttemptId: s.latest_attempt_id,
      canViewSubmission,
      focusLossCount: att?.focus_loss_count ?? 0,
      fullscreenExitCount: att?.fullscreen_exit_count ?? 0,
      lastHeartbeatAt: att?.last_heartbeat_at ?? null,
      lastMonitoringEventAt: att?.last_monitoring_event_at ?? null,
      lastMonitoringEventType: att?.last_monitoring_event_type ?? null,
      teacherNote: att?.teacher_feedback ?? null,
    };
  });

  return (
    <AssignmentMonitorClient
      classId={assignment.class_id ?? undefined}
      assignmentId={assignment.id}
      assignmentTitle={assignment.title}
      dueAt={assignment.due_at}
      durationMinutes={assignment.duration_minutes}
      fullscreenMonitoring={Boolean(assignment.fullscreen_monitoring)}
      monitoringThrottleSeconds={assignment.monitoring_throttle_seconds ?? 15}
      serverNowIso={new Date().toISOString()}
      rows={rows}
    />
  );
}
