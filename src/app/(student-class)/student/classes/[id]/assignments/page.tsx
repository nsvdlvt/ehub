import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";
import { canStudentViewScore } from "@/features/grading/visibility";
import {
  formatFractionAsDecimal,
  officialScore,
  storedScore,
  type RationalScore,
} from "@/features/grading/rational";
import {
  StudentClassAssignmentsClient,
  type StudentAssignmentItem,
} from "@/components/student/student-class-assignments-client";
import type { ResultVisibilityMode } from "@/types/database";

export default async function StudentClassAssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ selected?: string }>;
}) {
  const [{ id: classParam }, query] = await Promise.all([params, searchParams]);
  const user = await requireStudentUser();
  const [{ meta }, supabase] = await Promise.all([
    loadStudentClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  // RLS strictly limits assignments to accessible items for this student (class / group / student target)
  const { data: rawAssignments } = await supabase
    .from("assignments")
    .select(
      "id, title, instructions, folder_name, assignment_kind, assignment_mode, status, starts_at, due_at, duration_minutes, is_timed, auto_submit_on_expire, max_attempts, scoring_method, password_enabled, prevent_answer_review, student_result_permission, result_release_mode, result_release_at, result_visibility, results_released, created_at, exam_version_id, exam:exams(total_points)"
    )
    .eq("school_id", schoolId)
    .eq("class_id", classId)
    .in("status", ["published", "closed"])
    .order("created_at", { ascending: false });

  const list = rawAssignments ?? [];
  const assignmentIds = list.map((a) => a.id);

  // SECURITY DEFINER RPC returns ONLY structural counts & exact max score (zero answers/explanations/password)
  const [statusResult, attemptsResult, { data: metaRows }] =
    await Promise.all([
      assignmentIds.length
        ? supabase
            .from("assignment_student_status")
            .select("assignment_id, status, attempts_used, official_exact, official_score, latest_attempt_id")
            .eq("student_id", user.id)
            .in("assignment_id", assignmentIds)
        : Promise.resolve({ data: null }),
      assignmentIds.length
        ? supabase
            .from("exam_attempts")
            .select(
              "id, assignment_id, attempt_number, status, total_score, max_score, earned_exact, maximum_exact, expires_at, submitted_at, created_at"
            )
            .eq("student_id", user.id)
            .in("assignment_id", assignmentIds)
            .order("attempt_number", { ascending: false })
        : Promise.resolve({ data: null }),
      assignmentIds.length
        ? supabase.rpc("get_student_class_assignments_meta", {
            p_class_id: classId,
          })
        : Promise.resolve({ data: null }),
    ]);

  let statusRows = statusResult.data;
  let attemptRows = attemptsResult.data;

  // Auto-finalize any expired in-progress attempts on load so timer expiry is continuous even after leaving the exam page
  const nowCheck = new Date();
  const assignmentById = new Map(list.map((a) => [a.id, a]));
  const expiredInProgress = (attemptRows ?? []).filter((att) => {
    if (att.status !== "in_progress" || !att.expires_at) return false;
    const assign = assignmentById.get(att.assignment_id);
    if (!assign?.is_timed || assign.auto_submit_on_expire === false) return false;
    return new Date(att.expires_at) <= nowCheck;
  });

  if (expiredInProgress.length > 0) {
    await Promise.all(
      expiredInProgress.map((att) =>
        finalizeAndGradeAttempt({
          attemptId: att.id,
          schoolId,
          submissionMode: "auto_submitted",
        }).catch(() => null)
      )
    );
    const [refreshedStatus, refreshedAttempts] = await Promise.all([
      supabase
        .from("assignment_student_status")
        .select("assignment_id, status, attempts_used, official_exact, official_score, latest_attempt_id")
        .eq("student_id", user.id)
        .in("assignment_id", assignmentIds),
      supabase
        .from("exam_attempts")
        .select(
          "id, assignment_id, attempt_number, status, total_score, max_score, earned_exact, maximum_exact, expires_at, submitted_at, created_at"
        )
        .eq("student_id", user.id)
        .in("assignment_id", assignmentIds)
        .order("attempt_number", { ascending: false }),
    ]);
    statusRows = refreshedStatus.data;
    attemptRows = refreshedAttempts.data;
  }

  const statusMap = new Map((statusRows ?? []).map((s) => [s.assignment_id, s]));
  const attemptsByAssignment = new Map<string, NonNullable<typeof attemptRows>>();
  for (const att of attemptRows ?? []) {
    const arr = attemptsByAssignment.get(att.assignment_id) ?? [];
    arr.push(att);
    attemptsByAssignment.set(att.assignment_id, arr);
  }

  const maxExactByVersion = new Map<string, { numerator: string; denominator: string }>();
  const qCountByVersion = new Map<string, number>();
  for (const m of (metaRows ?? []) as Array<{
    assignment_id: string;
    exam_version_id: string | null;
    maximum_exact: RationalScore | null;
    question_count: number | null;
  }>) {
    if (!m.exam_version_id) continue;
    if (m.maximum_exact) {
      maxExactByVersion.set(m.exam_version_id, storedScore(m.maximum_exact, 0));
    }
    qCountByVersion.set(m.exam_version_id, Number(m.question_count ?? 0));
  }

  const now = new Date();
  const items: StudentAssignmentItem[] = list.map((a) => {
    const stRow = statusMap.get(a.id);
    const myAttempts = attemptsByAssignment.get(a.id) ?? [];
    const inProgress = myAttempts.find((att) => att.status === "in_progress") ?? null;
    const submittedList = myAttempts.filter((att) =>
      ["submitted", "auto_submitted", "grading", "graded"].includes(att.status)
    );
    const latestSubmitted = submittedList[0] ?? null;

    const attemptsUsed = Math.max(
      stRow?.attempts_used ?? 0,
      myAttempts.length
    );

    const notOpenedYet = Boolean(a.starts_at && new Date(a.starts_at) > now);
    const pastDue =
      a.status === "closed" || Boolean(a.due_at && new Date(a.due_at) < now);
    const exhausted = attemptsUsed >= a.max_attempts;

    const scoreVisible = canStudentViewScore(
      {
        result_visibility: a.result_visibility as ResultVisibilityMode,
        results_released: Boolean(a.results_released),
        due_at: a.due_at,
        student_result_permission: a.student_result_permission,
        result_release_mode: a.result_release_mode,
        result_release_at: a.result_release_at,
      },
      now
    );

    const examObj = Array.isArray(a.exam) ? a.exam[0] : a.exam;
    const versionMaxFrac = a.exam_version_id
      ? maxExactByVersion.get(a.exam_version_id) ?? null
      : null;
    const maxFrac = versionMaxFrac
      ? versionMaxFrac
      : storedScore(null, Number(examObj?.total_points ?? 10));
    const maxNumber =
      Number(maxFrac.denominator) > 0
        ? Number(maxFrac.numerator) / Number(maxFrac.denominator)
        : 10;
    const maxLabel = formatFractionAsDecimal(maxFrac, 2);

    const gradedFracs = submittedList
      .filter((att) => att.status === "graded")
      .map((att) => storedScore(att.earned_exact, Number(att.total_score ?? 0)));

    // Only compute and expose official score & bar percentage when scoreVisible is TRUE
    let officialLabel: string | null = null;
    let progressPercent = 0;

    if (scoreVisible && submittedList.length > 0 && gradedFracs.length > 0) {
      const offFrac = stRow?.official_exact
        ? storedScore(stRow.official_exact, 0)
        : officialScore(gradedFracs, a.scoring_method);
      const offNumber =
        Number(offFrac.denominator) > 0
          ? Number(offFrac.numerator) / Number(offFrac.denominator)
          : 0;
      officialLabel = formatFractionAsDecimal(offFrac, 2);
      progressPercent =
        maxNumber > 0
          ? Math.max(0, Math.min(100, (offNumber / maxNumber) * 100))
          : 0;
    }

    let stateKey: StudentAssignmentItem["stateKey"];
    if (inProgress) {
      stateKey = "in_progress";
    } else if (notOpenedYet) {
      stateKey = "not_opened";
    } else if (submittedList.length > 0) {
      if (pastDue) {
        stateKey = "expired_submitted";
      } else if (exhausted) {
        stateKey = "submitted_exhausted";
      } else {
        stateKey = "submitted_can_retry";
      }
    } else if (pastDue) {
      stateKey = "expired_unsubmitted";
    } else {
      stateKey = "not_started";
    }

    return {
      id: a.id,
      title: a.title,
      instructions: a.instructions,
      folderName: a.folder_name ?? null,
      assignmentKind: a.assignment_kind,
      assignmentMode: a.assignment_mode,
      startsAt: a.starts_at,
      dueAt: a.due_at,
      durationMinutes: a.duration_minutes,
      isTimed: Boolean(a.is_timed),
      maxAttempts: a.max_attempts,
      attemptsUsed,
      scoringMethod: a.scoring_method,
      passwordEnabled: Boolean(a.password_enabled),
      studentResultPermission: a.student_result_permission,
      preventAnswerReview: Boolean(a.prevent_answer_review),
      createdAt: a.created_at,
      questionCount: a.exam_version_id
        ? (qCountByVersion.get(a.exam_version_id) ?? 0)
        : 0,
      maxScoreLabel: maxLabel,
      officialScoreLabel: officialLabel,
      progressPercent,
      scoreVisible,
      hasPendingManualGrading:
        Boolean(latestSubmitted) &&
        latestSubmitted!.status !== "graded" &&
        gradedFracs.length === 0,
      inProgressAttemptId: inProgress?.id ?? null,
      inProgressExpiresAt: inProgress?.expires_at ?? null,
      autoSubmitOnExpire: Boolean(a.auto_submit_on_expire ?? true),
      latestSubmittedAttemptId: latestSubmitted?.id ?? null,
      stateKey,
    };
  });

  // Student only sees folders that contain at least one accessible assignment
  const folders = Array.from(
    new Set(
      items
        .map((a) => (a.folderName ?? "").trim())
        .filter((name) => Boolean(name))
    )
  ).sort((a, b) => a.localeCompare(b, "vi"));

  return (
    <StudentClassAssignmentsClient
      classCode={meta.code}
      className={meta.name}
      assignments={items}
      folders={folders}
      serverNowIso={now.toISOString()}
      initialSelectedId={
        query.selected && items.some((a) => a.id === query.selected)
          ? query.selected
          : items[0]?.id ?? null
      }
    />
  );
}
