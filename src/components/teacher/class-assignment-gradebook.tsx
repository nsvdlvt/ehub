import {formatFractionAsDecimal} from "@/features/grading/rational";
import { notFound } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAfterDeadline } from "@/features/grading/visibility";
import {
  AssignmentMonitorClient,
  type MonitorStudentRow,
} from "@/components/teacher/assignment-monitor-client";

export async function ClassAssignmentGradebook({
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

  const { data: assignment, error: assignmentError } = await supabase
    .from("assignments")
    .select(
      "id, class_id, title, due_at, duration_minutes, fullscreen_monitoring, monitoring_throttle_seconds, audience_type, assignment_mode, exam:exams(total_points)"
    )
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (assignmentError) throw assignmentError;
  if (!assignment) notFound();

  const [
    { data: members },
    { data: targets },
    { data: statuses },
    { data: attempts },
    { data: notes },
  ] = await Promise.all([
    supabase
      .from("class_members")
      .select(
        "student_id, student:profiles!class_members_student_id_fkey(id, full_name, email, avatar_url)"
      )
      .eq("class_id", classId)
      .eq("status", "active"),
    supabase
      .from("assignment_targets")
      .select("target_type, student_id, group_id")
      .eq("assignment_id", assignmentId),
    supabase
      .from("assignment_student_status")
      .select("student_id, status, official_exact, official_score, best_score, latest_attempt_id")
      .eq("assignment_id", assignmentId),
    supabase
      .from("exam_attempts")
      .select(
        "id, student_id, attempt_number, status, started_at, submitted_at, total_score, max_score, duration_seconds, focus_loss_count, fullscreen_exit_count, last_heartbeat_at, last_monitoring_event_at, last_monitoring_event_type, teacher_feedback"
      )
      .eq("assignment_id", assignmentId)
      .order("attempt_number", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("student_teacher_notes")
      .select("student_id, note, created_at")
      .eq("class_id", classId)
      .order("created_at", { ascending: false }),
  ]);

  // Filter assigned students accurately for group/targeted assignments
  const groupIds = (targets ?? [])
    .filter((t) => t.target_type === "group" && t.group_id)
    .map((t) => t.group_id as string);
  const directStudentIds = new Set(
    (targets ?? [])
      .filter((t) => t.target_type === "student" && t.student_id)
      .map((t) => t.student_id as string)
  );
  const hasClassTarget =
    assignment.audience_type !== "selected_groups" &&
    ((targets ?? []).length === 0 || (targets ?? []).some((t) => t.target_type === "class"));

  const groupStudentIds = new Set<string>();
  if (groupIds.length > 0) {
    const { data: groupMembers } = await supabase
      .from("class_study_group_members")
      .select("student_id")
      .in("group_id", groupIds);
    for (const gm of groupMembers ?? []) {
      groupStudentIds.add(gm.student_id);
    }
  }

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
  const fallbackMaxScore = Number(examObj?.total_points ?? 0);
  const isPastDue = isAfterDeadline(assignment.due_at);
  const serverNowMs = new Date().getTime();

  const statusMap = new Map(
    (statuses ?? []).map((s) => [s.student_id, s])
  );

  const attemptById = new Map<string, NonNullable<typeof attempts>[number]>();
  const latestAttemptByStudent = new Map<string, NonNullable<typeof attempts>[number]>();
  const submissions = new Map<string, Array<{ id: string; number: number }>>();
  for (const att of attempts ?? []) {
    if (["submitted", "auto_submitted", "grading", "graded"].includes(att.status)) {
      const history = submissions.get(att.student_id) ?? [];
      history.push({ id: att.id, number: att.attempt_number });
      submissions.set(att.student_id, history);
    }
    attemptById.set(att.id, att);
    if (!latestAttemptByStudent.has(att.student_id)) {
      latestAttemptByStudent.set(att.student_id, att);
    }
  }

  const noteByStudent = new Map<string, string>();
  for (const n of notes ?? []) {
    if (!noteByStudent.has(n.student_id) && n.note) {
      noteByStudent.set(n.student_id, n.note);
    }
  }

  const rosterStudents = (members ?? []).filter((m) => {
    if (hasClassTarget) return true;
    return directStudentIds.has(m.student_id) || groupStudentIds.has(m.student_id);
  });

  const studentMap = new Map<
    string,
    { id: string; full_name: string; email: string; avatar_url: string | null }
  >();
  for (const m of rosterStudents) {
    const stu = Array.isArray(m.student) ? m.student[0] : m.student;
    studentMap.set(m.student_id, {
      id: m.student_id,
      full_name: stu?.full_name || "Học sinh",
      email: stu?.email || "",
      avatar_url: stu?.avatar_url ?? null,
    });
  }

  const rows: MonitorStudentRow[] = Array.from(studentMap.values()).map((stu) => {
    const statusRow = statusMap.get(stu.id);
    const attempt =
      (statusRow?.latest_attempt_id
        ? attemptById.get(statusRow.latest_attempt_id)
        : undefined) ?? latestAttemptByStudent.get(stu.id);

    const effectiveRawStatus = attempt?.status ?? statusRow?.status ?? "not_started";
    const isSubmittedLate = Boolean(
      attempt?.submitted_at &&
        assignment.due_at &&
        new Date(attempt.submitted_at).getTime() > new Date(assignment.due_at).getTime()
    );

    let displayStatus: MonitorStudentRow["displayStatus"] = "not_started";
    if (effectiveRawStatus === "graded") {
      displayStatus = assignment.assignment_mode==="original_document"?"graded":"submitted";
    } else if (effectiveRawStatus === "grading") {
      displayStatus = "grading";
    } else if (["submitted", "auto_submitted"].includes(effectiveRawStatus)) {
      displayStatus = isSubmittedLate ? "late_submission" : "submitted";
    } else if (effectiveRawStatus === "in_progress") {
      const hbMs = attempt?.last_heartbeat_at
        ? new Date(attempt.last_heartbeat_at).getTime()
        : null;
      if (hbMs && serverNowMs - hbMs > 150_000) {
        displayStatus = "disconnected";
      } else {
        displayStatus = "in_progress";
      }
    } else if (isPastDue) {
      displayStatus = "overdue";
    }

    // Strict restriction: never allow opening or exposing an in-progress attempt's score/answers
    const canViewSubmission =
      Boolean(attempt?.id) &&
      (["submitted", "auto_submitted"].includes(effectiveRawStatus) ||
        effectiveRawStatus === "grading" ||
        effectiveRawStatus === "graded");

    const officialOrLatestScore = canViewSubmission
      ? statusRow?.official_score !== null && statusRow?.official_score !== undefined
        ? statusRow.official_exact ? Number(formatFractionAsDecimal(statusRow.official_exact)) : Number(statusRow.official_score)
        : attempt?.total_score !== null && attempt?.total_score !== undefined
        ? Number(attempt.total_score)
        : null
      : null;

    return {
      studentId: stu.id,
      submissions: submissions.get(stu.id) ?? [],
      fullName: stu.full_name,
      email: stu.email,
      avatarUrl: stu.avatar_url,
      rawStatus: effectiveRawStatus,
      displayStatus,
      isLateSubmission: isSubmittedLate,
      startedAt: attempt?.started_at ?? null,
      submittedAt: canViewSubmission ? attempt?.submitted_at ?? null : null,
      durationSeconds: attempt?.duration_seconds ?? null,
      attemptNumber: attempt?.attempt_number ?? 0,
      bestScore: officialOrLatestScore,
      maxScore: Number(attempt?.max_score ?? fallbackMaxScore),
      latestAttemptId: attempt?.id ?? statusRow?.latest_attempt_id ?? null,
      canViewSubmission,
      focusLossCount: attempt?.focus_loss_count ?? 0,
      fullscreenExitCount: attempt?.fullscreen_exit_count ?? 0,
      lastHeartbeatAt: attempt?.last_heartbeat_at ?? null,
      lastMonitoringEventAt: attempt?.last_monitoring_event_at ?? null,
      lastMonitoringEventType: attempt?.last_monitoring_event_type ?? null,
      teacherNote: attempt?.teacher_feedback ?? noteByStudent.get(stu.id) ?? null,
    };
  });

  // Order nicely: active/alerts first, then submitted/graded, then not_started
  const priority: Record<MonitorStudentRow["displayStatus"], number> = {
    disconnected: 0,
    in_progress: 1,
    late_submission: 2,
    submitted: 3,
    grading: 4,
    graded: 5,
    overdue: 6,
    not_started: 7,
  };
  rows.sort((a, b) => {
    const pDiff = priority[a.displayStatus] - priority[b.displayStatus];
    if (pDiff !== 0) return pDiff;
    return a.fullName.localeCompare(b.fullName, "vi");
  });

  return (
    <AssignmentMonitorClient
      gradebook
      classId={classId}
      classCode={meta.code}
      assignmentId={assignment.id}
      assignmentTitle={assignment.title}
      dueAt={assignment.due_at}
      durationMinutes={assignment.duration_minutes}
      fullscreenMonitoring={Boolean(assignment.fullscreen_monitoring)}
      monitoringThrottleSeconds={assignment.monitoring_throttle_seconds ?? 15}
      serverNowIso={new Date(serverNowMs).toISOString()}
      rows={rows}
    />
  );
}
