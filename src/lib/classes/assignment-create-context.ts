import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function loadClassAssignmentCreateContext(classParam: string) {
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const [{ data: exams }, { data: members }] = await Promise.all([
    supabase
      .from("exams")
      .select("id, title, default_duration_minutes, class_id")
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .eq("is_archived", false)
      .order("updated_at", { ascending: false }),
    supabase
      .from("class_members")
      .select("student:profiles!class_members_student_id_fkey(id, full_name, email)")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
  ]);

  const students: Array<{ id: string; full_name: string; email: string }> = [];
  for (const m of members ?? []) {
    const stu = Array.isArray(m.student) ? m.student[0] : m.student;
    if (stu) students.push(stu);
  }

  return {
    user,
    meta,
    exams: exams ?? [],
    students,
  };
}
