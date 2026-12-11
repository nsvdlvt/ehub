import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClassSettingsClient } from "@/components/teacher/class-settings-client";

export default async function TeacherClassSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classId } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classId),
    createSupabaseServerClient(),
  ]);
  const schoolId = user.schoolId!;

  const [{ data: schoolYears }, { data: grades }] = await Promise.all([
    supabase
      .from("school_years")
      .select("id, name")
      .eq("school_id", schoolId)
      .order("starts_on", { ascending: false }),
    supabase
      .from("grades")
      .select("id, name")
      .eq("school_id", schoolId)
      .order("level_order"),
  ]);

  return (
    <ClassSettingsClient
      classMeta={{
        id: meta.id,
        name: meta.name,
        code: meta.code,
        room: meta.room,
        description: meta.description,
        allowSelfJoin: meta.allowSelfJoin,
        isArchived: meta.isArchived,
        schoolYearId: meta.schoolYearId,
        gradeId: meta.gradeId,
      }}
      schoolYears={schoolYears ?? []}
      grades={grades ?? []}
    />
  );
}
