import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ClassStudyGroupsClient,
  type ClassStudentOption,
  type StudyGroupItem,
} from "@/components/teacher/class-study-groups-client";

export default async function TeacherClassStudyGroupsPage({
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

  const [{ data: groupRows }, { data: memberRows }] = await Promise.all([
    supabase
      .from("class_study_groups")
      .select("id, name, created_at, class_study_group_members(student_id)")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("name"),
    supabase
      .from("class_members")
      .select("student_id, student:profiles!class_members_student_id_fkey(id, full_name, email)")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
  ]);

  const groups: StudyGroupItem[] = (groupRows ?? []).map((g) => {
    const members = Array.isArray(g.class_study_group_members)
      ? g.class_study_group_members
      : [];
    return {
      id: g.id,
      name: g.name,
      createdAt: g.created_at,
      memberIds: members.map((m) => m.student_id),
    };
  });

  const students: ClassStudentOption[] = [];
  for (const row of memberRows ?? []) {
    const stu = Array.isArray(row.student) ? row.student[0] : row.student;
    if (stu) {
      students.push({
        id: stu.id,
        fullName: stu.full_name ?? "Học sinh",
        email: stu.email ?? "",
      });
    }
  }
  students.sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));

  return (
    <ClassStudyGroupsClient
      classCode={meta.code}
      className={meta.name}
      groups={groups}
      students={students}
    />
  );
}
