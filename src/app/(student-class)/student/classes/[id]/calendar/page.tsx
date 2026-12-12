import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CalendarClient,
  type UnifiedCalendarEvent,
} from "@/components/shared/calendar-client";

export default async function StudentClassCalendarPage({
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
  const schoolId = user.schoolId!;

  const [{ data: assignments }, { data: statuses }, { data: customEvents }] =
    await Promise.all([
      supabase
        .from("assignments")
        .select("id, title, starts_at, due_at, status")
        .eq("school_id", schoolId)
        .eq("class_id", classId)
        .in("status", ["published", "closed"]),
      supabase
        .from("assignment_student_status")
        .select("assignment_id, status")
        .eq("student_id", user.id),
      supabase
        .from("calendar_events")
        .select("id, title, description, event_type, starts_at, ends_at, class_id, color")
        .eq("school_id", schoolId)
        .eq("class_id", classId),
    ]);

  const statusMap = new Map(
    (statuses ?? []).map((s) => [s.assignment_id, s.status])
  );
  const events: UnifiedCalendarEvent[] = [];

  for (const a of assignments ?? []) {
    const st = statusMap.get(a.id) ?? "not_started";
    const isCompleted = st === "submitted" || st === "graded";
    if (a.starts_at) {
      events.push({
        id: `start-${a.id}`,
        source: isCompleted ? "completed" : "assignment_start",
        title: `Mở bài: ${a.title}`,
        description: isCompleted ? "Đã hoàn thành" : "Có thể bắt đầu làm bài",
        startsAt: a.starts_at,
        endsAt: a.due_at,
        classId,
        className: meta.name,
        eventType: "exam",
        color: isCompleted ? "#169447" : "#2188db",
        href: `/student/classes/${meta.code}/assignments?selected=${a.id}`,
        isCompleted,
      });
    }
    if (a.due_at) {
      events.push({
        id: `due-${a.id}`,
        source: isCompleted ? "completed" : "assignment_due",
        title: `Hạn nộp: ${a.title}`,
        description: isCompleted ? "Đã nộp bài" : "Hạn chót nộp bài",
        startsAt: a.due_at,
        endsAt: null,
        classId,
        className: meta.name,
        eventType: "deadline",
        color: isCompleted ? "#169447" : "#f44336",
        href: `/student/classes/${meta.code}/assignments?selected=${a.id}`,
        isCompleted,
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
      canDelete: false,
    });
  }

  return (
    <div className="space-y-4">
      <div className="border-b border-[#e2e4e8] pb-3">
        <h1 className="text-[18px] font-semibold text-[#1e293b]">
          Lịch học lớp {meta.name}
        </h1>
        <p className="text-[13px] text-[#858585]">
          Theo dõi lịch làm bài tập và thời hạn nộp bài của lớp {meta.code}.
        </p>
      </div>
      <CalendarClient
        role="student"
        events={events}
        classes={[{ id: classId, name: meta.name }]}
      />
    </div>
  );
}
