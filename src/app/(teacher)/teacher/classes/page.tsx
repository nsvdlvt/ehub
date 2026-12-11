import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClassesClient, type TeacherClassItem } from "@/components/teacher/classes-client";

export default async function TeacherClassesPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: classesRows }, { data: schoolYears }, { data: grades }, { data: subjects }] =
    await Promise.all([
      supabase
        .from("classes")
        .select(
          "id, name, code, room, description, school_year_id, grade_id, school_year:school_years(name), grade:grades(name), class_members(id, status)"
        )
        .eq("school_id", schoolId)
        .eq("is_archived", false)
        .order("name"),
      supabase
        .from("school_years")
        .select("id, name, is_current")
        .eq("school_id", schoolId)
        .order("starts_on", { ascending: false }),
      supabase
        .from("grades")
        .select("id, name")
        .eq("school_id", schoolId)
        .order("level_order"),
      supabase
        .from("subjects")
        .select("id, name")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("name"),
    ]);

  const classes: TeacherClassItem[] = (classesRows ?? []).map((row) => {
    const sy = Array.isArray(row.school_year) ? row.school_year[0] : row.school_year;
    const gr = Array.isArray(row.grade) ? row.grade[0] : row.grade;
    const members = Array.isArray(row.class_members) ? row.class_members : [];
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      room: row.room,
      description: row.description,
      school_year_id: row.school_year_id,
      school_year_name: sy?.name ?? "Không rõ",
      grade_id: row.grade_id,
      grade_name: gr?.name ?? null,
      student_count: members.filter((m) => m.status === "active").length,
    };
  });

  return (
    <ClassesClient
      classes={classes}
      schoolYears={schoolYears ?? []}
      grades={grades ?? []}
      subjects={subjects ?? []}
    />
  );
}
