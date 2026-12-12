import {formatFractionAsDecimal,officialScore,storedScore} from "@/features/grading/rational";
import { notFound } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AssignmentDetailClient } from "@/components/teacher/assignment-detail-client";

export async function AssignmentOverview({
  params,
}: {
  params: Promise<{ id: string; assignmentId: string }>;
}) {
  const { id: classParam, assignmentId } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const { data: assignment } = await supabase
    .from("assignments")
    .select(
      "id, class_id, title, assignment_mode, status, results_released, allow_resubmission, duration_minutes, max_attempts, starts_at, due_at, exam:exams(title, total_points)"
    )
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) notFound();

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;

  const {data:statuses,error}=await supabase.from("assignment_student_status").select("status,official_exact,official_score,best_score").eq("assignment_id",assignmentId);
  if(error) throw error;
  const completed=statuses.filter(r=>["submitted","graded"].includes(r.status));
  const scores=completed.filter(r=>r.official_score!=null||r.best_score!=null).map(r=>storedScore(r.official_exact,r.official_score??r.best_score));
  return (<>
    <div className="flex flex-wrap gap-6 rounded-lg border p-3 text-sm">
      <span>Đã nộp <b>{completed.length}/{statuses.length}</b></span>
      <span>Đang làm <b>{statuses.filter(r=>r.status==="in_progress").length}</b></span>
      {scores.length>0&&<><span>Điểm trung bình <b>{formatFractionAsDecimal(officialScore(scores,"average"))}</b></span>
      <span>Cao nhất <b>{formatFractionAsDecimal(officialScore(scores,"highest"))}</b></span></>}
    </div>
    <AssignmentDetailClient
      classId={classId}
      classCode={meta.code}
      assignment={{
        id: assignment.id,
        title: assignment.title,
        examTitle:
          examObj?.title ??
          (assignment.assignment_mode === "original_document"
            ? "Giữ nguyên file gốc"
            : "Bài tập lớp"),
        status: assignment.status,
        manualResults: assignment.assignment_mode==="original_document",
        resultsReleased: Boolean(assignment.results_released),
        allowResubmission: Boolean(assignment.allow_resubmission),
        durationMinutes: assignment.duration_minutes,
        maxAttempts: assignment.max_attempts,
        startsAt: assignment.starts_at,
        dueAt: assignment.due_at,
      }}
      overviewOnly
      studentStatuses={[]}
    /></>
  );
}
