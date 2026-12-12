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
    .select("id, title, description, material_type, file_name, external_url, storage_bucket, storage_path, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .eq("category", "material")
    .order("created_at", { ascending: false });

  const enriched = await Promise.all(
    (materials ?? []).map(async (m) => {
      let download_url: string | null = null;
      if (m.storage_path) {
        const { data } = await supabase.storage
          .from(m.storage_bucket || "class-materials")
          .createSignedUrl(m.storage_path, 3600);
        download_url = data?.signedUrl ?? null;
      }
      return {
        id: m.id,
        title: m.title,
        description: m.description,
        material_type: m.material_type,
        file_name: m.file_name,
        external_url: m.external_url,
        download_url,
        created_at: m.created_at,
      };
    })
  );

  return (
    <ClassMaterialsClient
      classId={classId}
      className={meta.name}
      materials={enriched}
      category="material"
    />
  );
}
