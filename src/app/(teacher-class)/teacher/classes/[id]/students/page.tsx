import { notFound } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ClassStudentsClient,
  type ManagedStudentRow,
} from "@/components/teacher/class-students-client";

export default async function TeacherClassStudentsPage({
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

  const [
    { data: cls },
    { data: members },
    { data: otherClasses },
    { data: invitations },
    { data: classAssignments },
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, code, allow_self_join")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("class_members")
      .select(
        "id, student_id, roll_number, joined_at, student:profiles!class_members_student_id_fkey(id, full_name, email, student_code)"
      )
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active")
      .order("joined_at", { ascending: true }),
    supabase
      .from("classes")
      .select("id, name, code")
      .eq("school_id", schoolId)
      .eq("is_archived", false)
      .neq("id", classId)
      .order("name"),
    supabase
      .from("school_invitations")
      .select("id, code, uses_count, max_uses")
      .eq("school_id", schoolId)
      .eq("class_id", classId)
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("assignments")
      .select("id")
      .eq("class_id", classId)
      .eq("school_id", schoolId),
  ]);

  if (!cls) notFound();

  const classAssignmentIds = (classAssignments ?? []).map((a) => a.id);
  const studentIds = (members ?? []).map((m) => m.student_id);

  const { data: attempts } =
    studentIds.length > 0 && classAssignmentIds.length > 0
      ? await supabase
          .from("exam_attempts")
          .select("student_id, assignment_id, total_score, max_score, status")
          .in("student_id", studentIds)
          .in("assignment_id", classAssignmentIds)
          .in("status", ["submitted", "auto_submitted", "graded"])
      : { data: [] };

  const students: ManagedStudentRow[] = (members ?? []).map((m) => {
    const stu = Array.isArray(m.student) ? m.student[0] : m.student;
    const stuAttempts = (attempts ?? []).filter((a) => a.student_id === m.student_id);
    const completedAssignments = new Set(stuAttempts.map((a) => a.assignment_id)).size;
    const pcts = stuAttempts
      .filter((a) => Number(a.max_score) > 0)
      .map((a) => (Number(a.total_score) / Number(a.max_score)) * 100);
    const averagePct =
      pcts.length > 0
        ? Math.round(pcts.reduce((sum, p) => sum + p, 0) / pcts.length)
        : null;

    return {
      memberId: m.id,
      studentId: m.student_id,
      fullName: stu?.full_name ?? "Học sinh",
      email: stu?.email ?? "",
      studentCode: stu?.student_code ?? null,
      rollNumber: m.roll_number,
      joinedAt: m.joined_at,
      completedCount: completedAssignments,
      totalAssigned: classAssignmentIds.length,
      averagePct,
    };
  });

  return (
    <ClassStudentsClient
      classId={cls.id}
      className={cls.name}
      classCode={cls.code}
      initialAllowSelfJoin={Boolean(cls.allow_self_join)}
      students={students}
      otherClasses={otherClasses ?? []}
      invitations={invitations ?? []}
    />
  );
}
