import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CalendarClient,
  type UnifiedCalendarEvent,
} from "@/components/shared/calendar-client";

export default async function TeacherCalendarPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: classes }, { data: assignments }, { data: customEvents }] =
    await Promise.all([
      supabase
        .from("classes")
        .select("id, name")
        .eq("school_id", schoolId)
        .eq("is_archived", false)
        .order("name"),
      supabase
        .from("assignments")
        .select(
          "id, title, starts_at, due_at, status, assignment_targets(class_id)"
        )
        .eq("school_id", schoolId)
        .eq("teacher_id", user.id),
      supabase
        .from("calendar_events")
        .select("id, title, description, event_type, starts_at, ends_at, class_id, color")
        .eq("school_id", schoolId)
        .eq("user_id", user.id),
    ]);

  const classMap = new Map((classes ?? []).map((c) => [c.id, c.name]));
  const unified: UnifiedCalendarEvent[] = [];

  const statusLabels: Record<string, string> = {
    published: "Đã giao",
    closed: "Đã đóng",
    draft: "Bản nháp",
    archived: "Đã lưu trữ",
  };

  for (const a of assignments ?? []) {
    const targets = Array.isArray(a.assignment_targets) ? a.assignment_targets : [];
    const firstClassId = targets.find((t) => t.class_id)?.class_id ?? null;
    const className = firstClassId ? (classMap.get(firstClassId) ?? null) : null;
    const statusLabel = statusLabels[a.status] ?? a.status;

    if (a.starts_at) {
      unified.push({
        id: `start-${a.id}`,
        source: "assignment_start",
        title: `Mở đề thi: ${a.title}`,
        description: `Trạng thái: ${statusLabel}`,
        startsAt: a.starts_at,
        endsAt: a.due_at,
        classId: firstClassId,
        className,
        eventType: "exam",
        color: "#0d9488",
        href: `/teacher/assignments/${a.id}/monitor`,
      });
    }

    if (a.due_at) {
      unified.push({
        id: `due-${a.id}`,
        source: "assignment_due",
        title: `Hạn nộp: ${a.title}`,
        description: `Hạn chót bài giao (${statusLabel})`,
        startsAt: a.due_at,
        endsAt: null,
        classId: firstClassId,
        className,
        eventType: "deadline",
        color: "#dc2626",
        href: `/teacher/assignments/${a.id}/monitor`,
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

  return (
    <CalendarClient
      role="teacher"
      events={unified}
      classes={classes ?? []}
    />
  );
}
