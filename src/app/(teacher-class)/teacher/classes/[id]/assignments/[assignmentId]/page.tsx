import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  formatFractionAsDecimal,
  officialScore,
  parseDecimalToFraction,
  storedScore,
  sumFractions,
  type RationalScore,
} from "@/features/grading/rational";

const ZERO_FRACTION: RationalScore = { numerator: "0", denominator: "1" };
import {
  AssignmentGradebookTable,
  type GradebookRow,
} from "@/components/teacher/detail/assignment-gradebook-table";
import {
  AssignmentOverviewPanel,
  type OverviewStatsData,
} from "@/components/teacher/detail/assignment-overview-panel";
import {
  QuestionAnalyticsPanel,
  type QuestionAnalyticRow,
} from "@/components/teacher/detail/question-analytics-panel";
import {
  AssignmentExamContentPanel,
  type ExamContentQuestionItem,
  type OriginalDocumentPreviewItem,
} from "@/components/teacher/detail/assignment-exam-content-panel";
import {
  AssignmentSolutionsPanel,
  type SignedAssetFile,
  type SolutionQuestionItem,
} from "@/components/teacher/detail/assignment-solutions-panel";
import {
  StudentStyleExamPreview,
  type PreviewQuestion,
} from "@/components/teacher/detail/student-style-exam-preview";
import { cn } from "@/lib/utils/cn";
import type { RichTextDoc } from "@/types/database";

const DETAIL_TABS = [
  { key: "gradebook", label: "Bảng điểm" },
  { key: "overview", label: "Tổng quan" },
  { key: "analytics", label: "Thống số câu" },
  { key: "exam", label: "Đề bài" },
  { key: "solutions", label: "Lời giải" },
] as const;

type DetailTab = (typeof DETAIL_TABS)[number]["key"];

export default async function TeacherAssignmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; assignmentId: string }>;
  searchParams: Promise<{ tab?: string; preview?: string }>;
}) {
  const [{ id: classParam, assignmentId }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const user = await requireTeacherUser();
  const [{ meta }, allowed, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    canAccessAssignment(user, assignmentId),
    createSupabaseServerClient(),
  ]);

  if (!allowed) notFound();

  const schoolId = user.schoolId!;
  const classId = meta.id;

  const { data: assignment } = await supabase
    .from("assignments")
    .select("*, exam:exams(total_points)")
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) notFound();

  const activeTab: DetailTab = DETAIL_TABS.some((t) => t.key === query.tab)
    ? (query.tab as DetailTab)
    : "gradebook";
  const isPreview = activeTab === "exam" && query.preview === "1";

  const [
    { data: memberRows },
    { data: studyGroupRows },
    { data: targetRows },
    { data: statusRows },
    { data: attemptRows },
    { data: versionRow },
    { data: rgRows },
    { data: questionRows },
    { data: keyRevisionRows },
    { data: fileRows },
  ] = await Promise.all([
    supabase
      .from("class_members")
      .select(
        "student_id, student:profiles!class_members_student_id_fkey(id, full_name, email, avatar_url)"
      )
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
    supabase
      .from("class_study_groups")
      .select("id, name, class_study_group_members(student_id)")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("name"),
    supabase
      .from("assignment_targets")
      .select("target_type, student_id, group_id")
      .eq("assignment_id", assignmentId),
    supabase
      .from("assignment_student_status")
      .select("student_id, status, attempts_used, official_exact, official_score, latest_attempt_id")
      .eq("assignment_id", assignmentId),
    supabase
      .from("exam_attempts")
      .select(
        "id, student_id, attempt_number, status, total_score, max_score, earned_exact, maximum_exact, duration_seconds, submitted_at, focus_loss_count, fullscreen_exit_count, created_at"
      )
      .eq("assignment_id", assignmentId)
      .order("attempt_number", { ascending: false }),
    assignment.exam_version_id
      ? supabase
          .from("exam_versions")
          .select("id, maximum_exact")
          .eq("id", assignment.exam_version_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    assignment.exam_version_id
      ? supabase
          .from("reading_groups")
          .select("id, title, instructions, passage_content, passage_text, order_index")
          .eq("exam_version_id", assignment.exam_version_id)
          .order("order_index")
      : Promise.resolve({ data: [] }),
    assignment.exam_version_id
      ? supabase
          .from("questions")
          .select(
            "id, order_index, question_type, prompt_json, prompt_text, explanation_json, points, metadata, reading_group_id, question_options(id, label, content_json, content_text, is_correct, order_index)"
          )
          .eq("exam_version_id", assignment.exam_version_id)
          .order("order_index")
      : Promise.resolve({ data: [] }),
    supabase
      .from("key_revisions")
      .select("id, question_id, correct_ids")
      .eq("assignment_id", assignmentId)
      .order("id", { ascending: false }),
    supabase
      .from("assignment_files")
      .select("id, file_name, mime_type, file_role, storage_bucket, storage_path")
      .eq("assignment_id", assignmentId)
      .order("audio_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  // Latest key revisions by questionId
  const keyOverrideMap = new Map<string, Set<string>>();
  for (const rev of keyRevisionRows ?? []) {
    if (!keyOverrideMap.has(rev.question_id) && Array.isArray(rev.correct_ids)) {
      keyOverrideMap.set(rev.question_id, new Set(rev.correct_ids.map(String)));
    }
  }

  const rgMap = new Map((rgRows ?? []).map((g) => [g.id, g]));
  const questionsList = questionRows ?? [];

  // Map questions cleanly for Preview / Exam / Solutions / Analytics
  const structuredQuestions: PreviewQuestion[] = questionsList.map((q, idx) => {
    const rawOpts = Array.isArray(q.question_options)
      ? [...q.question_options].sort((a, b) => a.order_index - b.order_index)
      : [];
    const override = keyOverrideMap.get(q.id);
    const rg = q.reading_group_id ? rgMap.get(q.reading_group_id) ?? null : null;
    const metaScoring = (q.metadata as Record<string, unknown> | null)?.scoring as
      | { exactScore?: RationalScore }
      | undefined;
    const exactScore = metaScoring?.exactScore
      ? storedScore(metaScoring.exactScore, Number(q.points ?? 1))
      : storedScore(null, Number(q.points ?? 1));

    return {
      id: q.id,
      displayOrder: idx + 1,
      questionType: q.question_type,
      promptText: q.prompt_text ?? "",
      promptJson: (q.prompt_json as RichTextDoc | null) ?? null,
      explanationJson: (q.explanation_json as RichTextDoc | null) ?? null,
      exactScore,
      readingGroup: rg
        ? {
            id: rg.id,
            title: rg.title,
            instructions: rg.instructions,
            passageContent: (rg.passage_content as RichTextDoc | null) ?? null,
            passageText: rg.passage_text,
          }
        : null,
      options: rawOpts.map((opt, oIdx) => ({
        id: opt.id,
        label: opt.label || String.fromCharCode(65 + oIdx),
        contentText: opt.content_text ?? "",
        contentJson: (opt.content_json as RichTextDoc | null) ?? null,
        isCorrect: override ? override.has(opt.id) : Boolean(opt.is_correct),
      })),
    };
  });

  if (isPreview) {
    return (
      <StudentStyleExamPreview
        title={assignment.title}
        durationMinutes={assignment.duration_minutes}
        questions={structuredQuestions}
        exitHref={`/teacher/classes/${meta.code}/assignments/${assignmentId}`}
      />
    );
  }

  // Resolve target audience roster
  const activeStudentMap = new Map<
    string,
    { id: string; fullName: string; email: string; avatarUrl: string | null }
  >();
  for (const m of memberRows ?? []) {
    const stu = Array.isArray(m.student) ? m.student[0] : m.student;
    activeStudentMap.set(m.student_id, {
      id: m.student_id,
      fullName: stu?.full_name ?? "Học sinh",
      email: stu?.email ?? "",
      avatarUrl: stu?.avatar_url ?? null,
    });
  }

  const groupStudentMap = new Map<string, Set<string>>();
  const studentGroupsMap = new Map<string, string[]>();
  const studyGroupOptions = (studyGroupRows ?? []).map((g) => {
    const gm = Array.isArray(g.class_study_group_members)
      ? g.class_study_group_members
      : [];
    const set = new Set<string>();
    for (const row of gm) {
      if (activeStudentMap.has(row.student_id)) {
        set.add(row.student_id);
        const cur = studentGroupsMap.get(row.student_id) ?? [];
        cur.push(g.id);
        studentGroupsMap.set(row.student_id, cur);
      }
    }
    groupStudentMap.set(g.id, set);
    return { id: g.id, name: g.name };
  });

  const targets = targetRows ?? [];
  const targetGroupIds = targets
    .filter((t) => t.target_type === "group" && t.group_id)
    .map((t) => t.group_id as string);
  const targetStudentIds = new Set(
    targets
      .filter((t) => t.target_type === "student" && t.student_id)
      .map((t) => t.student_id as string)
  );
  const hasClassTarget =
    assignment.audience_type !== "selected_groups" &&
    (targets.length === 0 || targets.some((t) => t.target_type === "class"));

  const assignedStudentIds = new Set<string>();
  if (hasClassTarget) {
    for (const sid of activeStudentMap.keys()) assignedStudentIds.add(sid);
  } else {
    for (const gid of targetGroupIds) {
      for (const sid of groupStudentMap.get(gid) ?? []) assignedStudentIds.add(sid);
    }
    for (const sid of targetStudentIds) {
      if (activeStudentMap.has(sid)) assignedStudentIds.add(sid);
    }
  }

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
  const maxFrac = versionRow?.maximum_exact
    ? storedScore(versionRow.maximum_exact, 10)
    : questionsList.length > 0
      ? sumFractions(structuredQuestions.map((q) => q.exactScore))
      : storedScore(null, Number(examObj?.total_points ?? 10));
  const maxNumber =
    Number(maxFrac.denominator) > 0
      ? Number(maxFrac.numerator) / Number(maxFrac.denominator)
      : 10;
  const maxScoreDisplay = formatFractionAsDecimal(maxFrac, 2);

  const statusByStudent = new Map((statusRows ?? []).map((s) => [s.student_id, s]));
  const attemptsByStudent = new Map<string, NonNullable<typeof attemptRows>>();
  for (const att of attemptRows ?? []) {
    const arr = attemptsByStudent.get(att.student_id) ?? [];
    arr.push(att);
    attemptsByStudent.set(att.student_id, arr);
  }

  const gradebookRows: GradebookRow[] = Array.from(assignedStudentIds)
    .map((sid) => {
      const stu = activeStudentMap.get(sid);
      if (!stu) return null;
      const stRow = statusByStudent.get(sid);
      const stuAttempts = attemptsByStudent.get(sid) ?? [];
      const inProgressAtt = stuAttempts.find((a) => a.status === "in_progress") ?? null;
      const submittedAtts = stuAttempts.filter((a) =>
        ["submitted", "auto_submitted", "grading", "graded"].includes(a.status)
      );
      const latestSubmitted = submittedAtts[0] ?? null;
      const latestAny = stuAttempts[0] ?? null;

      let status: GradebookRow["status"] = "not_started";
      if (inProgressAtt && submittedAtts.length === 0) {
        status = "in_progress";
      } else if (submittedAtts.some((a) => a.status === "graded")) {
        status = "graded";
      } else if (submittedAtts.length > 0) {
        status = "submitted";
      }

      const gradedFracs = submittedAtts
        .filter((a) => a.status === "graded")
        .map((a) => storedScore(a.earned_exact, Number(a.total_score ?? 0)));

      let officialScoreDisplay: string | null = null;
      if (gradedFracs.length > 0) {
        const offFrac = stRow?.official_exact
          ? storedScore(stRow.official_exact, 0)
          : officialScore(gradedFracs, assignment.scoring_method);
        officialScoreDisplay = formatFractionAsDecimal(offFrac, 2);
      }

      const leaveCount = stuAttempts.reduce(
        (sum, a) => sum + (a.focus_loss_count ?? 0) + (a.fullscreen_exit_count ?? 0),
        0
      );

      // Server restriction: NEVER link or expose submitted attempt answers while in_progress with no prior submission
      const canViewSubmission = Boolean(latestSubmitted);

      return {
        studentId: sid,
        fullName: stu.fullName,
        email: stu.email,
        avatarUrl: stu.avatarUrl,
        groupIds: studentGroupsMap.get(sid) ?? [],
        status,
        attemptsUsed: Math.max(stRow?.attempts_used ?? 0, stuAttempts.length),
        maxAttempts: assignment.max_attempts,
        officialScoreDisplay,
        maxScoreDisplay,
        durationSeconds: latestSubmitted?.duration_seconds ?? null,
        submittedAt: latestSubmitted?.submitted_at ?? null,
        leaveCount,
        latestAttemptId: canViewSubmission
          ? latestSubmitted!.id
          : latestAny?.id ?? null,
        canViewSubmission,
      } satisfies GradebookRow;
    })
    .filter((r): r is GradebookRow => r !== null)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));

  // Compute real Overview stats
  const officialFracs: RationalScore[] = [];
  const durations: number[] = [];
  for (const r of gradebookRows) {
    if (r.durationSeconds !== null) durations.push(r.durationSeconds);
    if (r.officialScoreDisplay !== null) {
      const f = parseDecimalToFraction(r.officialScoreDisplay.replace(",", "."));
      if (f) officialFracs.push(f);
    }
  }
  const officialNums = officialFracs.map(
    (f) => Number(f.numerator) / Number(f.denominator || 1)
  );
  const avgFrac =
    officialFracs.length > 0
      ? (() => {
          const s = sumFractions(officialFracs);
          return {
            numerator: s.numerator,
            denominator: String(BigInt(s.denominator) * BigInt(officialFracs.length)),
          };
        })()
      : ZERO_FRACTION;

  const maxOfficialFrac =
    officialFracs.length > 0
      ? officialScore(officialFracs, "highest")
      : ZERO_FRACTION;
  const lowestNum =
    officialNums.length > 0 ? Math.min(...officialNums) : 0;

  const avgDurationSec =
    durations.length > 0
      ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length)
      : 0;

  const bucketsDef = [
    { label: "Dưới 50%", min: -1, max: maxNumber * 0.5 },
    { label: "50% – 69%", min: maxNumber * 0.5, max: maxNumber * 0.7 },
    { label: "70% – 84%", min: maxNumber * 0.7, max: maxNumber * 0.85 },
    { label: "85% – 100%", min: maxNumber * 0.85, max: maxNumber + 0.01 },
  ];
  const buckets = bucketsDef.map((b) => {
    const count = officialNums.filter((n) => n >= b.min && n < b.max).length;
    return {
      label: b.label,
      count,
      pct:
        officialNums.length > 0
          ? Math.round((count / officialNums.length) * 100)
          : 0,
    };
  });

  const submittedCount = gradebookRows.filter(
    (r) => r.status === "submitted" || r.status === "graded"
  ).length;
  const inProgressCount = gradebookRows.filter(
    (r) => r.status === "in_progress"
  ).length;
  const notStartedCount = gradebookRows.filter(
    (r) => r.status === "not_started"
  ).length;

  const overviewStats: OverviewStatsData = {
    assignedCount: gradebookRows.length,
    notStartedCount,
    inProgressCount,
    submittedCount,
    completionRatePct:
      gradebookRows.length > 0
        ? Math.round((submittedCount / gradebookRows.length) * 100)
        : 0,
    avgScoreDisplay:
      officialFracs.length > 0 ? formatFractionAsDecimal(avgFrac, 2) : "—",
    highestScoreDisplay:
      officialFracs.length > 0 ? formatFractionAsDecimal(maxOfficialFrac, 2) : "—",
    lowestScoreDisplay:
      officialNums.length > 0 ? lowestNum.toFixed(2).replace(/\.00$/, "") : "—",
    maxScoreDisplay,
    avgDurationLabel:
      durations.length > 0
        ? `${Math.floor(avgDurationSec / 60)}p ${avgDurationSec % 60}s`
        : "—",
    buckets,
    status: assignment.status,
    resultsReleased: Boolean(assignment.results_released),
  };

  // Compute Question Analytics only when analytics tab requested
  let analyticRows: QuestionAnalyticRow[] = [];
  const submittedAttemptIds = (attemptRows ?? [])
    .filter((a) => ["submitted", "auto_submitted", "graded"].includes(a.status))
    .map((a) => a.id);

  if (activeTab === "analytics" && structuredQuestions.length > 0) {
    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    const analyticsClient = hasServiceKey ? createSupabaseAdminClient() : supabase;
    const { data: answerRows } = submittedAttemptIds.length
      ? await analyticsClient
          .from("student_answers")
          .select("attempt_id, question_id, answer_data, is_correct")
          .in("attempt_id", submittedAttemptIds)
      : { data: null };

    const answersByQuestion = new Map<
      string,
      Array<{ answer_data: Record<string, unknown>; is_correct: boolean | null }>
    >();
    for (const ans of answerRows ?? []) {
      const arr = answersByQuestion.get(ans.question_id) ?? [];
      arr.push({
        answer_data: (ans.answer_data as Record<string, unknown>) ?? {},
        is_correct: ans.is_correct,
      });
      answersByQuestion.set(ans.question_id, arr);
    }

    analyticRows = structuredQuestions.map((q) => {
      const qAnswers = answersByQuestion.get(q.id) ?? [];
      const optionCounts = new Map<string, number>();
      let correctCount = 0;
      let incorrectCount = 0;

      for (const a of qAnswers) {
        if (a.is_correct === true) correctCount += 1;
        else if (a.is_correct === false) incorrectCount += 1;

        const singleId = a.answer_data.selected_option_id;
        if (typeof singleId === "string" && singleId) {
          optionCounts.set(singleId, (optionCounts.get(singleId) ?? 0) + 1);
        }
        const multiIds = a.answer_data.selected_option_ids;
        if (Array.isArray(multiIds)) {
          for (const oid of multiIds) {
            if (typeof oid === "string" && oid) {
              optionCounts.set(oid, (optionCounts.get(oid) ?? 0) + 1);
            }
          }
        }
      }

      const answeredTotal = correctCount + incorrectCount;
      const unansweredCount = Math.max(0, submittedAttemptIds.length - answeredTotal);
      const accuracyPct =
        submittedAttemptIds.length > 0
          ? Math.round((correctCount / submittedAttemptIds.length) * 100)
          : 0;

      return {
        questionId: q.id,
        displayOrder: q.displayOrder,
        promptPreview: q.promptText,
        questionType: q.questionType,
        correctLabelSummary: q.options
          .filter((o) => o.isCorrect)
          .map((o) => o.label)
          .join(", "),
        correctCount,
        incorrectCount,
        unansweredCount,
        accuracyPct,
        maxPointsDisplay: formatFractionAsDecimal(q.exactScore, 4),
        optionBreakdown: q.options.map((opt) => ({
          optionId: opt.id,
          label: opt.label,
          isCorrect: opt.isCorrect,
          count: optionCounts.get(opt.id) ?? 0,
        })),
      };
    });
  }

  // Signed asset URLs for Exam & Solutions tabs
  const signedAssets: Array<SignedAssetFile & { mimeType: string }> = [];
  if ((activeTab === "exam" || activeTab === "solutions") && (fileRows ?? []).length > 0) {
    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    const storageClient = hasServiceKey ? createSupabaseAdminClient() : supabase;
    for (const f of fileRows ?? []) {
      const { data: signed } = await storageClient.storage
        .from(f.storage_bucket || "assignment-files")
        .createSignedUrl(f.storage_path, 3600);
      if (signed?.signedUrl) {
        signedAssets.push({
          id: f.id,
          fileName: f.file_name,
          fileRole: f.file_role,
          mimeType: f.mime_type || "application/octet-stream",
          signedUrl: signed.signedUrl,
        });
      }
    }
  }

  const documentFiles: OriginalDocumentPreviewItem[] = signedAssets
    .filter((f) => f.fileRole === "original_document" || f.fileRole === "supporting_attachment")
    .map((f) => ({
      id: f.id,
      fileName: f.fileName,
      mimeType: f.mimeType,
      signedUrl: f.signedUrl,
    }));

  const solutionFiles = signedAssets.filter((f) => f.fileRole === "solution_file");
  const audioFiles = signedAssets.filter((f) => f.fileRole === "listening_audio");

  const examContentQuestions: ExamContentQuestionItem[] = structuredQuestions.map((q) => ({
    id: q.id,
    displayOrder: q.displayOrder,
    questionType: q.questionType,
    promptText: q.promptText,
    promptJson: q.promptJson,
    explanationJson: q.explanationJson,
    pointsDisplay: formatFractionAsDecimal(q.exactScore, 4),
    readingGroup: q.readingGroup,
    options: q.options,
  }));

  const solutionQuestions: SolutionQuestionItem[] = structuredQuestions.map((q, idx) => {
    const rawMeta = questionsList[idx]?.metadata as Record<string, unknown> | null;
    const video =
      rawMeta && typeof rawMeta.solutionVideoUrl === "string"
        ? rawMeta.solutionVideoUrl
        : null;
    return {
      id: q.id,
      displayOrder: q.displayOrder,
      correctLabelSummary: q.options
        .filter((o) => o.isCorrect)
        .map((o) => o.label)
        .join(", "),
      explanationJson: q.explanationJson,
      solutionVideoUrl: video,
    };
  });

  const baseHref = `/teacher/classes/${meta.code}/assignments/${assignmentId}`;
  const isObjective = assignment.assignment_mode !== "original_document";

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Unified Detail Focus Header + 5 Tabs (Spec Section 84) */}
      <div className="flex h-13 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e2e4e8] px-4">
        <div className="flex min-w-0 items-center gap-1.5 text-[14px]">
          <Link
            href={`/teacher/classes/${meta.code}/assignments?selected=${assignmentId}`}
            className="font-medium text-[#64748b] hover:text-[#2188db]"
          >
            Bài tập
          </Link>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#858585]" />
          <h1 className="truncate font-semibold text-[#1e293b]">
            {assignment.title}
          </h1>
        </div>

        <nav
          aria-label="Mục chi tiết bài tập"
          className="flex items-center gap-1 overflow-x-auto"
        >
          {DETAIL_TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <Link
                key={t.key}
                href={`${baseHref}?tab=${t.key}`}
                className={cn(
                  "shrink-0 rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition-colors",
                  active
                    ? "bg-[#e3f1fc] text-[#2188db]"
                    : "text-[#475569] hover:bg-[#f8fafc] hover:text-[#1e293b]"
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Scrollable Active Tab Content (Full Width, No Class Sidebar) */}
      <div className="min-h-0 flex-1 overflow-y-auto ehub-scroll bg-[#f8fafc]/40 p-4 sm:p-6">
        <div className="mx-auto max-w-7xl">
          {activeTab === "gradebook" ? (
            <AssignmentGradebookTable
              assignmentId={assignmentId}
              classCode={meta.code}
              rows={gradebookRows}
              studyGroups={studyGroupOptions}
              isObjective={isObjective}
            />
          ) : null}

          {activeTab === "overview" ? (
            <AssignmentOverviewPanel
              classCode={meta.code}
              assignmentId={assignmentId}
              stats={overviewStats}
            />
          ) : null}

          {activeTab === "analytics" ? (
            <QuestionAnalyticsPanel
              rows={analyticRows}
              totalSubmittedAttempts={submittedAttemptIds.length}
            />
          ) : null}

          {activeTab === "exam" ? (
            <AssignmentExamContentPanel
              classCode={meta.code}
              assignmentId={assignmentId}
              questions={examContentQuestions}
              documentFiles={documentFiles}
              instructions={assignment.instructions}
            />
          ) : null}

          {activeTab === "solutions" ? (
            <AssignmentSolutionsPanel
              questions={solutionQuestions}
              solutionFiles={solutionFiles}
              audioFiles={audioFiles}
              solutionVideoUrl={assignment.solution_video_url}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
