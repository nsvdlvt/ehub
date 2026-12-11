import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CreateExamClient } from "@/components/teacher/create-exam-client";

export default async function CreateExamPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: subjects }, { data: grades }] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("grades")
      .select("id, name")
      .eq("school_id", schoolId)
      .order("level_order"),
  ]);

  return <CreateExamClient subjects={subjects ?? []} grades={grades ?? []} />;
}
