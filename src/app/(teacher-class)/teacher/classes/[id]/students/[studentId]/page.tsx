import { notFound } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  StudentDetailClient,
  type TeacherNoteRow,
} from "@/components/teacher/student-detail-client";

export default async function TeacherStudentDetailPage({
  params,
}: {
  params: Promise<{ id: string; studentId: string }>;
}) {
  const { id: classParam, studentId } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const [
    { data: cls },
    { data: membership },
    { data: allMemberships },
    { data: notesRows },
    { data: classAssignments },
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("class_members")
      .select(
        "roll_number, joined_at, student:profiles!class_members_student_id_fkey(id, full_name, email, phone, student_code)"
      )
      .eq("class_id", classId)
      .eq("student_id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("class_members")
      .select("class:classes(id, name, code)")
      .eq("student_id", studentId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
    supabase
      .from("student_teacher_notes")
      .select(
        "id, note, is_shared_with_student, created_at, teacher:profiles!student_teacher_notes_teacher_id_fkey(full_name)"
      )
      .eq("class_id", classId)
      .eq("student_id", studentId)
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false }),
    supabase
      .from("assignments")
      .select("id")
      .eq("class_id", classId)
      .eq("school_id", schoolId),
  ]);

  if (!cls || !membership) notFound();

  const stu = Array.isArray(membership.student)
    ? membership.student[0]
    : membership.student;
  if (!stu) notFound();

  const classAssignmentIds = (classAssignments ?? []).map((a) => a.id);

  const [{ data: statuses }, { data: attempts }] =
    classAssignmentIds.length > 0
      ? await Promise.all([
          supabase
            .from("assignment_student_status")
            .select(
              "assignment_id, status, best_score, assignment:assignments(id, title, due_at)"
            )
            .eq("student_id", studentId)
            .eq("school_id", schoolId)
            .in("assignment_id", classAssignmentIds),
          supabase
            .from("exam_attempts")
            .select(
              "id, status, total_score, max_score, submitted_at, assignment:assignments(title)"
            )
            .eq("student_id", studentId)
            .eq("school_id", schoolId)
            .in("assignment_id", classAssignmentIds)
            .in("status", ["submitted", "auto_submitted", "graded"])
            .order("submitted_at", { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }];

  const enrolledClasses = (allMemberships ?? [])
    .map((m) => (Array.isArray(m.class) ? m.class[0] : m.class))
    .filter((c): c is { id: string; name: string; code: string } => Boolean(c));

  const assignedTasks = (statuses ?? [])
    .map((s) => {
      const aObj = Array.isArray(s.assignment) ? s.assignment[0] : s.assignment;
      if (!aObj) return null;
      return {
        assignmentId: aObj.id,
        title: aObj.title,
        dueAt: aObj.due_at,
        status: s.status,
        bestScore: s.best_score !== null ? Number(s.best_score) : null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const attemptHistory = (attempts ?? []).map((att) => {
    const aObj = Array.isArray(att.assignment) ? att.assignment[0] : att.assignment;
    const total = Number(att.total_score ?? 0);
    const max = Number(att.max_score ?? 0);
    return {
      attemptId: att.id,
      assignmentTitle: aObj?.title ?? "Bài kiểm tra",
      status: att.status,
      totalScore: total,
      maxScore: max,
      pct: max > 0 ? Math.round((total / max) * 100) : 0,
      submittedAt: att.submitted_at,
    };
  });

  const initialNotes: TeacherNoteRow[] = (notesRows ?? []).map((n) => {
    const t = Array.isArray(n.teacher) ? n.teacher[0] : n.teacher;
    return {
      id: n.id,
      note: n.note,
      is_shared_with_student: n.is_shared_with_student,
      created_at: n.created_at,
      teacher_name: t?.full_name ?? null,
    };
  });

  return (
    <StudentDetailClient
      classId={cls.id}
      classCode={meta.code}
      className={cls.name}
      student={{
        id: stu.id,
        fullName: stu.full_name || "Học sinh",
        email: stu.email,
        phone: stu.phone,
        studentCode: stu.student_code,
        rollNumber: membership.roll_number,
        joinedAt: membership.joined_at,
      }}
      enrolledClasses={enrolledClasses}
      assignedTasks={assignedTasks}
      attemptHistory={attemptHistory}
      initialNotes={initialNotes}
    />
  );
}
