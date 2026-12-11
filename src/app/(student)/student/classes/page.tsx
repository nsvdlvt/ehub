import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  StudentClassesClient,
  type StudentClassCard,
} from "@/components/student/student-classes-client";

interface ClassDirectoryResponse {
  teachers?: Array<{
    id: string;
    full_name: string | null;
    is_homeroom: boolean;
    subject_name: string | null;
  }>;
}

export default async function StudentClassesPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const { data: memberships } = await supabase
    .from("class_members")
    .select(
      "class_id, class:classes(id, name, code, room, is_archived, school_year:school_years(name), grade:grades(name))"
    )
    .eq("student_id", user.id)
    .eq("school_id", schoolId)
    .eq("status", "active");

  const activeClasses = (memberships ?? [])
    .map((m) => (Array.isArray(m.class) ? m.class[0] : m.class))
    .filter((c): c is NonNullable<typeof c> => Boolean(c && !c.is_archived));

  const classIds = activeClasses.map((c) => c.id);

  // Fetch teacher names/subjects & assignment counts safely via RLS and scoped RPC
  const [{ data: classAssignments }, { data: statuses }, ...directories] =
    classIds.length > 0
      ? await Promise.all([
          supabase
            .from("assignments")
            .select("id, class_id")
            .in("class_id", classIds)
            .in("status", ["published", "closed"]),
          supabase
            .from("assignment_student_status")
            .select("assignment_id, status")
            .eq("student_id", user.id),
          ...classIds.map((cid) =>
            supabase.rpc("get_class_members_directory", { p_class_id: cid })
          ),
        ])
      : [{ data: [] }, { data: [] }];

  const directoryByClassId = new Map<string, ClassDirectoryResponse>();
  classIds.forEach((cid, idx) => {
    const res = directories[idx];
    if (res && "data" in res && res.data) {
      directoryByClassId.set(cid, res.data as ClassDirectoryResponse);
    }
  });

  const completedAssignmentIds = new Set(
    (statuses ?? [])
      .filter((s) => s.status === "submitted" || s.status === "graded")
      .map((s) => s.assignment_id)
  );

  const cards: StudentClassCard[] = activeClasses.map((cls) => {
    const sy = Array.isArray(cls.school_year) ? cls.school_year[0] : cls.school_year;
    const gr = Array.isArray(cls.grade) ? cls.grade[0] : cls.grade;
    const teachers = directoryByClassId.get(cls.id)?.teachers ?? [];
    const teacherNames = Array.from(
      new Set(
        teachers
          .map((t) => t.full_name)
          .filter((n): n is string => Boolean(n))
      )
    );
    const subjectNames = Array.from(
      new Set(
        teachers
          .map((t) => t.subject_name)
          .filter((n): n is string => Boolean(n))
      )
    );
    const clsAssignments = Array.from(
      new Set(
        (classAssignments ?? [])
          .filter((a) => a.class_id === cls.id)
          .map((a) => a.id)
      )
    );

    return {
      id: cls.id,
      name: cls.name,
      code: cls.code,
      room: cls.room,
      schoolYearName: sy?.name ?? "Đang hoạt động",
      gradeName: gr?.name ?? null,
      teacherNames,
      subjectNames,
      assignedCount: clsAssignments.length,
      completedCount: clsAssignments.filter((id) => completedAssignmentIds.has(id))
        .length,
    };
  });

  return <StudentClassesClient classes={cards} />;
}
