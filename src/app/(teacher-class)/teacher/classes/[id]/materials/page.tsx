import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClassMaterialsClient } from "@/components/teacher/class-materials-client";

export default async function TeacherClassMaterialsPage({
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

  const { data: materials } = await supabase
    .from("class_materials")
    .select("id, title, description, material_type, file_name, external_url, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .order("created_at", { ascending: false });

  return (
    <ClassMaterialsClient
      classId={classId}
      className={meta.name}
      materials={materials ?? []}
    />
  );
}
