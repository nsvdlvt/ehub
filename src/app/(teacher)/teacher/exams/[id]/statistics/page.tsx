import { notFound } from "next/navigation";
import { canManageExam, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { computeAssignmentAnalytics } from "@/features/analytics/metrics";
import {
  ExamStatisticsClient,
  type ExamQuestionStat,
  type ExamStudentResultRow,
} from "@/components/teacher/exam-statistics-client";

export default async function TeacherExamStatisticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireTeacherUser();
  if (!(await canManageExam(user, id))) notFound();

  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const { data: exam } = await supabase
    .from("exams")
    .select("id, title, current_version_id")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!exam) notFound();

  const { data: assignments } = await supabase
    .from("assignments")
    .select("id, title")
    .eq("exam_id", exam.id)
    .eq("school_id", schoolId);

  const assignmentIds = (assignments ?? []).map((a) => a.id);

  let totalAssigned = 0;
  let completedStudentIds = new Set<string>();
  let studentResults: ExamStudentResultRow[] = [];
  let questionStats: ExamQuestionStat[] = [];

  if (assignmentIds.length > 0) {
    const [{ data: statuses }, { data: attempts }] = await Promise.all([
      supabase
        .from("assignment_student_status")
        .select("student_id, status")
        .in("assignment_id", assignmentIds),
      supabase
        .from("exam_attempts")
        .select(
          "id, student_id, status, total_score, max_score, submitted_at, assignment:assignments(title), student:profiles!exam_attempts_student_id_fkey(full_name, email)"
        )
        .in("assignment_id", assignmentIds)
        .in("status", ["submitted", "auto_submitted", "graded"])
        .order("submitted_at", { ascending: false }),
    ]);

    const assignedStudents = new Set((statuses ?? []).map((s) => s.student_id));
    totalAssigned = assignedStudents.size;

    completedStudentIds = new Set(
      (statuses ?? [])
        .filter((s) => s.status === "submitted" || s.status === "graded")
        .map((s) => s.student_id)
    );

    studentResults = (attempts ?? []).map((att) => {
      const stu = Array.isArray(att.student) ? att.student[0] : att.student;
      const aObj = Array.isArray(att.assignment) ? att.assignment[0] : att.assignment;
      return {
        attemptId: att.id,
        studentName: stu?.full_name || "Học sinh",
        studentEmail: stu?.email || "",
        assignmentTitle: aObj?.title || "Bài giao",
        status: att.status,
        totalScore: Number(att.total_score ?? 0),
        maxScore: Number(att.max_score ?? 0),
        submittedAt: att.submitted_at,
      };
    });

    const attemptIds = studentResults.map((r) => r.attemptId);
    if (exam.current_version_id) {
      const { data: questions } = await supabase
        .from("questions")
        .select("id, order_index, prompt_text")
        .eq("exam_version_id", exam.current_version_id)
        .order("order_index");

      const { data: answers } =
        attemptIds.length > 0
          ? await supabase
              .from("student_answers")
              .select("question_id, is_correct")
              .in("attempt_id", attemptIds)
          : { data: [] };

      const statsMap = new Map<string, { total: number; correct: number }>();
      for (const ans of answers ?? []) {
        if (ans.is_correct === null) continue;
        const curr = statsMap.get(ans.question_id) ?? { total: 0, correct: 0 };
        curr.total += 1;
        if (ans.is_correct) curr.correct += 1;
        statsMap.set(ans.question_id, curr);
      }

      questionStats = (questions ?? []).map((q, idx) => {
        const s = statsMap.get(q.id) ?? { total: 0, correct: 0 };
        return {
          questionId: q.id,
          label: `Câu ${idx + 1}`,
          promptPreview: q.prompt_text,
          totalAttempts: s.total,
          correctCount: s.correct,
          accuracyPct: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
        };
      });
    }
  }

  const summary = computeAssignmentAnalytics(
    studentResults.map((r) => ({ totalScore: r.totalScore, maxScore: r.maxScore })),
    totalAssigned
  );

  const completedCount = completedStudentIds.size;
  const notCompletedCount = Math.max(0, totalAssigned - completedCount);

  return (
    <ExamStatisticsClient
      examId={exam.id}
      examTitle={exam.title}
      totalAssigned={totalAssigned}
      completedCount={completedCount}
      notCompletedCount={notCompletedCount}
      averageScore={summary.averageScore}
      highestScore={summary.highestScore}
      lowestScore={summary.lowestScore}
      completionRate={summary.completionRate}
      distribution={summary.distribution}
      questionStats={questionStats}
      studentResults={studentResults}
    />
  );
}
