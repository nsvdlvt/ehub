import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { canStudentViewCorrectAnswers, canStudentViewScore } from "@/features/grading/visibility";
import { StudentProgressClient } from "@/components/student/student-progress-client";
import type { ResultVisibilityMode } from "@/types/database";

export default async function StudentProgressPage() {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: statuses }, { data: attempts }] = await Promise.all([
    supabase
      .from("assignment_student_status")
      .select("assignment_id, status")
      .eq("student_id", user.id)
      .eq("school_id", schoolId),
    supabase
      .from("exam_attempts")
      .select(
        "id, exam_version_id, total_score, max_score, submitted_at, status, assignment:assignments(title, due_at, result_visibility, prevent_answer_review, review_permissions, student_result_permission, result_release_mode, result_release_at, results_released, exam:exams(subject:subjects(name)))"
      )
      .eq("student_id", user.id)
      .eq("school_id", schoolId)
      .in("status", ["submitted", "auto_submitted", "graded"])
      .order("submitted_at", { ascending: true }),
  ]);

  const totalAssigned = (statuses ?? []).length;
  const totalCompleted = (statuses ?? []).filter(
    (s) => s.status === "submitted" || s.status === "graded"
  ).length;
  const completionRate =
    totalAssigned > 0 ? Math.round((totalCompleted / totalAssigned) * 100) : 0;

  const subjectMap = new Map<string, { sum: number; count: number }>();
  const timeline: Array<{ label: string; scorePct: number; date: string }> = [];
  const answerVisibleAttemptIds: string[] = [];

  for (const att of attempts ?? []) {
    const aObj = Array.isArray(att.assignment) ? att.assignment[0] : att.assignment;
    if (!aObj) continue;

    const policy = {
      ...aObj, result_visibility: aObj.result_visibility as ResultVisibilityMode,
      results_released: Boolean(aObj.results_released),
      due_at: aObj.due_at,
    };

    if (canStudentViewScore(policy)) {
      const max = Number(att.max_score ?? 0);
      const total = Number(att.total_score ?? 0);
      const pct = max > 0 ? Math.round((total / max) * 100) : 0;

      timeline.push({
        label: aObj.title.slice(0, 14),
        scorePct: pct,
        date: att.submitted_at ?? "",
      });

      const examObj = Array.isArray(aObj.exam) ? aObj.exam[0] : aObj.exam;
      const subjObj = Array.isArray(examObj?.subject)
        ? examObj.subject[0]
        : examObj?.subject;
      const subjName = subjObj?.name ?? "Chung";
      const curr = subjectMap.get(subjName) ?? { sum: 0, count: 0 };
      curr.sum += pct;
      curr.count += 1;
      subjectMap.set(subjName, curr);
    }

    if (aObj.review_permissions?.status!==false && canStudentViewCorrectAnswers(policy)) {
      answerVisibleAttemptIds.push(att.id);
    }
  }

  const averagePct =
    timeline.length > 0
      ? Math.round(timeline.reduce((s, t) => s + t.scorePct, 0) / timeline.length)
      : 0;

  const subjectStats = Array.from(subjectMap.entries()).map(([subject, stat]) => ({
    subject,
    avgPct: Math.round(stat.sum / stat.count),
    count: stat.count,
  }));

  const standoutSubjects = subjectStats
    .filter((s) => s.avgPct >= 75)
    .sort((a, b) => b.avgPct - a.avgPct);

  // Compute topic/tag accuracy only for attempts where answers are released (enforced in SECURITY DEFINER RPC)
  const weakTopics: Array<{ topic: string; accuracyPct: number; attempts: number }> = [];
  if (answerVisibleAttemptIds.length > 0) {
    const { data: answers } = await supabase.rpc(
      "get_my_released_topic_accuracy",
      { p_attempt_ids: answerVisibleAttemptIds }
    );

    const topicMap = new Map<string, { total: number; correct: number }>();
    for (const ans of (answers ?? []) as Array<{
      is_correct: boolean | null;
      tags: string[] | null;
    }>) {
      if (ans.is_correct === null) continue;
      const tags = Array.isArray(ans.tags) && ans.tags.length > 0 ? ans.tags : [];
      for (const tag of tags) {
        const curr = topicMap.get(tag) ?? { total: 0, correct: 0 };
        curr.total += 1;
        if (ans.is_correct) curr.correct += 1;
        topicMap.set(tag, curr);
      }
    }

    for (const [topic, stat] of topicMap.entries()) {
      const pct = Math.round((stat.correct / stat.total) * 100);
      if (pct < 75) {
        weakTopics.push({ topic, accuracyPct: pct, attempts: stat.total });
      }
    }
    weakTopics.sort((a, b) => a.accuracyPct - b.accuracyPct);
  }

  return (
    <StudentProgressClient
      totalCompleted={totalCompleted}
      totalAssigned={totalAssigned}
      averagePct={averagePct}
      completionRate={completionRate}
      subjectStats={subjectStats}
      timeline={timeline}
      standoutSubjects={standoutSubjects}
      weakTopics={weakTopics}
    />
  );
}
