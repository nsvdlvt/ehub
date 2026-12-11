import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CalendarClient,
  type UnifiedCalendarEvent,
} from "@/components/shared/calendar-client";

export default async function StudentCalendarPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [
    { data: memberships },
    { data: assignments },
    { data: statuses },
    { data: customEvents },
  ] = await Promise.all([
    supabase
      .from("class_members")
      .select("class:classes(id, name)")
      .eq("student_id", user.id)
      .eq("school_id", schoolId)
      .eq("status", "active"),
    supabase
      .from("assignments")
      .select("id, title, starts_at, due_at, status, assignment_targets(class_id)")
      .eq("school_id", schoolId)
      .in("status", ["published", "closed"]),
    supabase
      .from("assignment_student_status")
      .select("assignment_id, status")
      .eq("student_id", user.id),
    supabase
      .from("calendar_events")
      .select("id, title, description, event_type, starts_at, ends_at, class_id, color")
      .eq("school_id", schoolId),
  ]);

  const classes = (memberships ?? [])
    .map((m) => (Array.isArray(m.class) ? m.class[0] : m.class))
    .filter((c): c is { id: string; name: string } => Boolean(c));

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const statusMap = new Map((statuses ?? []).map((s) => [s.assignment_id, s.status]));

  const unified: UnifiedCalendarEvent[] = [];

  for (const a of assignments ?? []) {
    const st = statusMap.get(a.id) ?? "not_started";
    const isCompleted = st === "submitted" || st === "graded";
    const targets = Array.isArray(a.assignment_targets) ? a.assignment_targets : [];
    const firstClassId = targets.find((t) => t.class_id)?.class_id ?? null;
    const className = firstClassId ? (classMap.get(firstClassId) ?? null) : null;

    if (a.starts_at) {
      unified.push({
        id: `start-${a.id}`,
        source: isCompleted ? "completed" : "assignment_start",
        title: `Bài thi: ${a.title}`,
        description: isCompleted ? "Đã hoàn thành" : "Mở cổng làm bài",
        startsAt: a.starts_at,
        endsAt: a.due_at,
        classId: firstClassId,
        className,
        eventType: "exam",
        color: isCompleted ? "#10b981" : "#0d9488",
        href: `/student/assignments/${a.id}`,
        isCompleted,
      });
    }

    if (a.due_at) {
      unified.push({
        id: `due-${a.id}`,
        source: isCompleted ? "completed" : "assignment_due",
        title: `Hạn nộp: ${a.title}`,
        description: isCompleted ? "Đã nộp bài" : "Hạn chót nộp bài",
        startsAt: a.due_at,
        endsAt: null,
        classId: firstClassId,
        className,
        eventType: "deadline",
        color: isCompleted ? "#10b981" : "#dc2626",
        href: `/student/assignments/${a.id}`,
        isCompleted,
      });
    }
  }

  for (const ev of customEvents ?? []) {
    unified.push({
      id: ev.id,
      source: "personal",
      title: ev.title,
      description: ev.description,
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      classId: ev.class_id,
      className: ev.class_id ? (classMap.get(ev.class_id) ?? null) : null,
      eventType: ev.event_type,
      color: ev.color || "#4f46e5",
      href: null,
      canDelete: true,
    });
  }

  return <CalendarClient role="student" events={unified} classes={classes} />;
}
