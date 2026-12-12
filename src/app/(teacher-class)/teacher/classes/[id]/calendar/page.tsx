import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CalendarClient,
  type UnifiedCalendarEvent,
} from "@/components/shared/calendar-client";

export default async function TeacherClassCalendarPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classParam } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const [{ data: assignments }, { data: customEvents }] = await Promise.all([
    supabase
      .from("assignments")
      .select("id, title, starts_at, due_at, status")
      .eq("school_id", schoolId)
      .eq("class_id", classId)
      .neq("status", "archived"),
    supabase
      .from("calendar_events")
      .select("id, title, description, event_type, starts_at, ends_at, class_id, color")
      .eq("school_id", schoolId)
      .eq("class_id", classId),
  ]);

  const statusLabels: Record<string, string> = {
    published: "Đã giao",
    closed: "Đã đóng",
    draft: "Bản nháp",
  };

  const events: UnifiedCalendarEvent[] = [];

  for (const a of assignments ?? []) {
    const statusLabel = statusLabels[a.status] ?? a.status;
    if (a.starts_at) {
      events.push({
        id: `start-${a.id}`,
        source: "assignment_start",
        title: `Mở bài: ${a.title}`,
        description: `Trạng thái: ${statusLabel}`,
        startsAt: a.starts_at,
        endsAt: a.due_at,
        classId,
        className: meta.name,
        eventType: "exam",
        color: "#2188db",
        href: `/teacher/classes/${meta.code}/assignments/${a.id}`,
      });
    }
    if (a.due_at) {
      events.push({
        id: `due-${a.id}`,
        source: "assignment_due",
        title: `Hạn nộp: ${a.title}`,
        description: `Hạn chót bài tập (${statusLabel})`,
        startsAt: a.due_at,
        endsAt: null,
        classId,
        className: meta.name,
        eventType: "deadline",
        color: "#f44336",
        href: `/teacher/classes/${meta.code}/assignments/${a.id}`,
      });
    }
  }

  for (const ev of customEvents ?? []) {
    events.push({
      id: ev.id,
      source: "personal",
      title: ev.title,
      description: ev.description,
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      classId: ev.class_id,
      className: meta.name,
      eventType: ev.event_type,
      color: ev.color || "#2188db",
      href: null,
      canDelete: true,
    });
  }

  return (
    <div className="space-y-4">
      <div className="border-b border-[#e2e4e8] pb-3">
        <h1 className="text-[18px] font-semibold text-[#1e293b]">
          Lịch học lớp {meta.name}
        </h1>
        <p className="text-[13px] text-[#858585]">
          Lịch mở bài tập, hạn nộp và các buổi học trong lớp {meta.code}.
        </p>
      </div>
      <CalendarClient
        role="teacher"
        events={events}
        classes={[{ id: classId, name: meta.name }]}
      />
    </div>
  );
}
