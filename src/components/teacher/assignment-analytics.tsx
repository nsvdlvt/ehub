import { notFound } from "next/navigation";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { computeAssignmentAnalytics } from "@/features/analytics/metrics";
import {
  AnalyticsClient,
  type StudentPerformanceRow,
} from "@/components/grading/analytics-client";

export async function AssignmentAnalytics({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireTeacherUser();
  if (!(await canAccessAssignment(user, id))) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, title, exam_version_id")
    .eq("id", id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!assignment) notFound();

  const [{ data: statuses }, { data: attempts }, { data: questions }] =
    await Promise.all([
      supabase
        .from("assignment_student_status")
        .select("student_id")
        .eq("assignment_id", id),
      supabase
        .from("exam_attempts")
        .select(
          "id, student_id, status, earned_exact, maximum_exact, total_score, max_score, submitted_at, student:profiles!exam_attempts_student_id_fkey(full_name, email)"
        )
        .eq("assignment_id", id)
        .in("status", ["submitted", "auto_submitted", "graded"])
        .order("submitted_at", { ascending: false }),
      assignment.exam_version_id
        ? supabase.from("questions").select("id, order_index").eq("exam_version_id", assignment.exam_version_id).order("order_index")
        : { data: [] },
    ]);

  const studentRows: StudentPerformanceRow[] = (attempts ?? []).map((att) => {
    const stu = Array.isArray(att.student) ? att.student[0] : att.student;
    return {
      attemptId: att.id,
      studentName: stu?.full_name || "Học sinh",
      studentEmail: stu?.email || "",
      status: att.status,
      totalScore: Number(att.total_score ?? 0),
      maxScore: Number(att.max_score ?? 0),
      submittedAt: att.submitted_at,
    };
  });

  const attemptIds = studentRows.map((r) => r.attemptId);
  const { data: answers } =
    attemptIds.length > 0
      ? await supabase
          .from("student_answers")
          .select("question_id, is_correct")
          .in("attempt_id", attemptIds)
      : { data: [] };

  const accMap = new Map<string, { total: number; correct: number }>();
  for (const ans of answers ?? []) {
    if (ans.is_correct === null) continue;
    const curr = accMap.get(ans.question_id) ?? { total: 0, correct: 0 };
    curr.total += 1;
    if (ans.is_correct) curr.correct += 1;
    accMap.set(ans.question_id, curr);
  }

  const questionAccuracy = (questions ?? []).map((q, idx) => {
    const stat = accMap.get(q.id) ?? { total: 0, correct: 0 };
    return {
      label: `Câu ${idx + 1}`,
      accuracyPct: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
    };
  });

  const stats = computeAssignmentAnalytics(
    (attempts??[]).map(r=>({studentId:r.student_id,exact:r.earned_exact,maximum:r.maximum_exact,totalScore:r.total_score,maxScore:r.max_score})),
    (statuses ?? []).length
  );

  return (
    <AnalyticsClient
      assignmentId={assignment.id}
      assignmentTitle={assignment.title}
      stats={stats}
      questionAccuracy={questionAccuracy}
      studentRows={studentRows}
    />
  );
}
