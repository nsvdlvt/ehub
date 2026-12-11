import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClassAnnouncementsClient } from "@/components/teacher/class-announcements-client";

export default async function TeacherClassAnnouncementsPage({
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

  const { data: announcements } = await supabase
    .from("class_announcements")
    .select("id, title, content, is_pinned, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <ClassAnnouncementsClient
      classId={classId}
      className={meta.name}
      announcements={announcements ?? []}
    />
  );
}
