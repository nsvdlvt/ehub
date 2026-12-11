import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ExamImportClient } from "@/components/teacher/exam-import-client";

export default async function TeacherExamImportPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: subjects }, { data: recentImports }] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("exam_imports")
      .select("id, file_name, file_type, status, provider_name, target_exam_id, created_at")
      .eq("school_id", schoolId)
      .eq("uploaded_by", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  return (
    <ExamImportClient
      subjects={subjects ?? []}
      recentImports={recentImports ?? []}
    />
  );
}
