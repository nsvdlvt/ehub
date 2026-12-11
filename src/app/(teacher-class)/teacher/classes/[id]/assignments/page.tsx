import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ClassAssignmentsClient,
  type TeacherClassAssignmentRow,
} from "@/components/teacher/class-assignments-client";
import type { AssignmentMode } from "@/types/database";

export default async function TeacherClassAssignmentsPage({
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

  const [{ data: assignments }, { count: activeStudentCount }] = await Promise.all([
    supabase
      .from("assignments")
      .select(
        "id, title, description, instructions, assignment_mode, status, is_timed, duration_minutes, max_attempts, starts_at, due_at, created_at, exam_version_id, teacher:profiles!assignments_teacher_id_fkey(full_name)"
      )
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false }),
    supabase
      .from("class_members")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
  ]);

  const assignmentIds = (assignments ?? []).map((a) => a.id);
  const versionIds = Array.from(
    new Set(
      (assignments ?? [])
        .map((a) => a.exam_version_id as string | null)
        .filter((id): id is string => Boolean(id))
    )
  );

  const [{ data: statuses }, { data: attempts }, { data: files }, { data: questions }] =
    assignmentIds.length > 0
      ? await Promise.all([
          supabase
            .from("assignment_student_status")
            .select("assignment_id, student_id, status")
            .in("assignment_id", assignmentIds),
          supabase
            .from("exam_attempts")
            .select("assignment_id, student_id, status, total_score, max_score")
            .in("assignment_id", assignmentIds),
          supabase
            .from("assignment_files")
            .select("assignment_id")
            .in("assignment_id", assignmentIds),
          versionIds.length > 0
            ? supabase
                .from("questions")
                .select("exam_version_id")
                .in("exam_version_id", versionIds)
            : Promise.resolve({ data: [] as Array<{ exam_version_id: string }> }),
        ])
      : [
          { data: [] },
          { data: [] },
          { data: [] },
          { data: [] },
        ];

  const totalClassStudents = activeStudentCount ?? 0;

  const qCountByVersion = new Map<string, number>();
  for (const q of questions ?? []) {
    qCountByVersion.set(q.exam_version_id, (qCountByVersion.get(q.exam_version_id) ?? 0) + 1);
  }

  const fileCountByAssign = new Map<string, number>();
  for (const f of files ?? []) {
    fileCountByAssign.set(f.assignment_id, (fileCountByAssign.get(f.assignment_id) ?? 0) + 1);
  }

  const rows: TeacherClassAssignmentRow[] = (assignments ?? []).map((a) => {
    const teacherObj = Array.isArray(a.teacher) ? a.teacher[0] : a.teacher;
    const assignStatuses = (statuses ?? []).filter((s) => s.assignment_id === a.id);
    const assignAttempts = (attempts ?? []).filter((att) => att.assignment_id === a.id);

    const submittedStudents = new Set(
      assignAttempts
        .filter((att) => ["submitted", "auto_submitted", "graded"].includes(att.status))
        .map((att) => att.student_id)
    );
    const submittedCount = submittedStudents.size;
    const targetPoolSize =
      assignStatuses.length > 0 ? assignStatuses.length : totalClassStudents;
    const notSubmittedCount = Math.max(0, targetPoolSize - submittedCount);

    const needsGradingCount = assignAttempts.filter(
      (att) => att.status === "submitted" || att.status === "auto_submitted"
    ).length;

    const gradedPct = assignAttempts
      .filter((att) => att.status === "graded" && Number(att.max_score) > 0)
      .map((att) => (Number(att.total_score) / Number(att.max_score)) * 100);
    const avgScorePct =
      gradedPct.length > 0
        ? Math.round(gradedPct.reduce((s, p) => s + p, 0) / gradedPct.length)
        : null;

    return {
      id: a.id,
      title: a.title,
      description: a.description ?? a.instructions ?? null,
      assignment_mode: (a.assignment_mode ?? "interactive") as AssignmentMode,
      status: a.status,
      is_timed: Boolean(a.is_timed ?? true),
      duration_minutes: a.duration_minutes,
      max_attempts: a.max_attempts,
      starts_at: a.starts_at,
      due_at: a.due_at,
      created_at: a.created_at,
      teacher_name: teacherObj?.full_name ?? "Giáo viên",
      class_name: meta.name,
      submitted_count: submittedCount,
      not_submitted_count: notSubmittedCount,
      needs_grading_count: needsGradingCount,
      avg_score_pct: avgScorePct,
      question_count: a.exam_version_id ? (qCountByVersion.get(a.exam_version_id) ?? 0) : 0,
      file_count: fileCountByAssign.get(a.id) ?? 0,
    };
  });

  return (
    <ClassAssignmentsClient
      classCode={meta.code}
      className={meta.name}
      assignments={rows}
    />
  );
}
