import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashAssignmentPassword } from "@/lib/security/assignment-password";
import {
  parseDecimalToFraction,
  sumFractions,
  validateTotalScore,
  type RationalScore,
} from "@/features/grading/rational";
import type { AuthenticatedUserContext } from "@/types/database";

export async function applyDraftToPublishedAssignment(params: {
  user: AuthenticatedUserContext;
  classId: string;
  classCode: string;
  assignmentId: string;
  draftId: string;
  password?: string;
  configOverride?: Record<string, unknown>;
}): Promise<{ ok: true; assignmentId: string; redirectTo: string } | { ok: false; status: number; error: string }> {
  const { user, classId, classCode, assignmentId, draftId, password, configOverride } = params;
  const schoolId = user.schoolId;
  if (!schoolId) {
    return { ok: false, status: 403, error: "Không có quyền truy cập" };
  }

  const draft = await loadDraftForClass(user, classId, draftId);
  if (!draft || draft.publishedAssignmentId !== assignmentId) {
    return { ok: false, status: 404, error: "Bản nháp không khớp với bài tập cần cập nhật" };
  }

  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  const admin = hasServiceKey
    ? createSupabaseAdminClient()
    : await createSupabaseServerClient();
  const { data: existingAssign } = await admin
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!existingAssign) {
    return { ok: false, status: 404, error: "Không tìm thấy bài tập" };
  }

  const cfg = { ...draft.configJson, ...(configOverride ?? {}) } as Record<string, unknown>;
  const title = String(cfg.title ?? draft.title ?? existingAssign.title ?? "").trim();
  if (!title) {
    return { ok: false, status: 400, error: "Tên bài tập không được để trống" };
  }

  const startsAt = (cfg.startsAt as string | null | undefined) ?? null;
  const dueAt = (cfg.dueAt as string | null | undefined) ?? null;
  if (startsAt && dueAt && new Date(dueAt).getTime() <= new Date(startsAt).getTime()) {
    return { ok: false, status: 400, error: "Hạn nộp bài phải sau thời gian bắt đầu" };
  }

  const isDoc = draft.creationMode === "original_document";
  let newVersionId = existingAssign.exam_version_id;
  let newMaxPoints = 10;

  if (!isDoc) {
    if (draft.questions.length === 0) {
      return { ok: false, status: 400, error: "Bài tập tương tác phải có ít nhất một câu hỏi" };
    }

    const questionFractions: RationalScore[] = draft.questions.map((q) => {
      const metaScoring = (q.metadata as Record<string, unknown> | null)?.scoring as
        | { exactScore?: RationalScore }
        | undefined;
      if (metaScoring?.exactScore) {
        return {
          numerator: String(metaScoring.exactScore.numerator),
          denominator: String(metaScoring.exactScore.denominator),
        };
      }
      return {
        numerator: String(Math.round(Number(q.points || 0) * 10000)),
        denominator: "10000",
      };
    });

    const totalFrac = sumFractions(questionFractions);
    const defaultMax = Number(totalFrac.numerator) / Number(totalFrac.denominator || 1);
    newMaxPoints = Number(cfg.maxScore ?? defaultMax);
    const expectedFrac = parseDecimalToFraction(String(newMaxPoints));
    if (!expectedFrac || !validateTotalScore(questionFractions, expectedFrac)) {
      return {
        ok: false,
        status: 400,
        error: `Tổng điểm các câu chưa khớp tổng điểm bài tập (${newMaxPoints}). Vui lòng chia đều hoặc điều chỉnh điểm từng câu.`,
      };
    }

    if (existingAssign.exam_id) {
      const { data: latestVer } = await admin
        .from("exam_versions")
        .select("version_number")
        .eq("exam_id", existingAssign.exam_id)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextVerNum = (latestVer?.version_number ?? 1) + 1;
      const { data: createdVer, error: verErr } = await admin
        .from("exam_versions")
        .insert({
          school_id: schoolId,
          exam_id: existingAssign.exam_id,
          version_number: nextVerNum,
          is_locked: true,
          locked_at: new Date().toISOString(),
          maximum_exact: totalFrac,
        })
        .select("id")
        .single();

      if (verErr || !createdVer) {
        return { ok: false, status: 500, error: verErr?.message ?? "Không thể tạo phiên bản đề mới" };
      }

      newVersionId = createdVer.id;

      const rgMap = new Map<string, string>();
      for (const rg of draft.readingGroups) {
        const { data: insertedRg } = await admin
          .from("reading_groups")
          .insert({
            school_id: schoolId,
            exam_version_id: newVersionId,
            title: rg.title,
            instructions: rg.instructions,
            passage_content: rg.passageContent,
            passage_text: rg.passageText,
            passage_media: rg.passageMedia,
            passage_type: rg.passageType,
            order_index: rg.orderIndex,
            source_page: rg.sourcePage,
          })
          .select("id")
          .single();
        if (insertedRg) rgMap.set(rg.id, insertedRg.id);
      }

      for (let i = 0; i < draft.questions.length; i += 1) {
        const q = draft.questions[i]!;
        const { data: insertedQ } = await admin
          .from("questions")
          .insert({
            school_id: schoolId,
            exam_id: existingAssign.exam_id,
            exam_version_id: newVersionId,
            reading_group_id: q.readingGroupId ? (rgMap.get(q.readingGroupId) ?? null) : null,
            question_type: q.questionType,
            order_index: i,
            prompt_json: q.promptJson,
            prompt_text: q.promptText,
            answer_key: q.answerKey,
            explanation_json: q.explanationJson,
            points: q.points,
            difficulty: q.difficulty,
            metadata: q.metadata,
            explanation_source: q.explanationSource,
            explanation_media: q.explanationMedia,
            teacher_notes: q.teacherNotes,
          })
          .select("id")
          .single();

        if (insertedQ && q.options.length > 0) {
          await admin.from("question_options").insert(
            q.options.map((o, oIdx) => ({
              school_id: schoolId,
              question_id: insertedQ.id,
              label: o.label,
              content_json: o.contentJson,
              content_text: o.contentText,
              match_target: o.matchTarget ?? null,
              is_correct: o.isCorrect,
              order_index: oIdx,
            }))
          );
        }
      }

      await admin
        .from("exams")
        .update({
          title,
          current_version_id: newVersionId,
          total_points: newMaxPoints,
        })
        .eq("id", existingAssign.exam_id);
    }
  }

  const audienceTypeRaw = String(cfg.audienceType ?? existingAssign.audience_type);
  const selectedGroupIds = Array.isArray(cfg.selectedGroupIds)
    ? (cfg.selectedGroupIds as string[])
    : Array.isArray(cfg.targetGroupIds)
      ? (cfg.targetGroupIds as string[])
      : [];
  const selectedStudentIds = Array.isArray(cfg.selectedStudentIds)
    ? (cfg.selectedStudentIds as string[])
    : [];

  const dbAudienceType =
    audienceTypeRaw === "all_class" ? "all_class" : "selected_groups";

  const folderName =
    typeof cfg.folderName === "string" && cfg.folderName.trim()
      ? cfg.folderName.trim()
      : null;

  const passwordEnabled = Boolean(cfg.passwordEnabled);
  const newPasswordHash =
    passwordEnabled && password && password.trim()
      ? hashAssignmentPassword(password.trim())
      : passwordEnabled
        ? existingAssign.password_hash
        : null;

  const { error: updateErr } = await admin
    .from("assignments")
    .update({
      title,
      description: String(cfg.description ?? draft.description ?? "") || null,
      instructions: String(cfg.instructions ?? draft.instructions ?? "") || null,
      folder_name: folderName,
      exam_version_id: newVersionId,
      assignment_kind: cfg.isExam ? "exam" : "assignment",
      starts_at: startsAt,
      due_at: dueAt,
      is_timed: Boolean(cfg.isTimed ?? existingAssign.is_timed),
      duration_minutes: Number(cfg.durationMinutes ?? existingAssign.duration_minutes),
      max_attempts: Number(cfg.maxAttempts ?? existingAssign.max_attempts),
      shuffle_questions: Boolean(cfg.shuffleQuestions),
      shuffle_options: Boolean(cfg.shuffleOptions),
      password_enabled: passwordEnabled,
      password_hash: newPasswordHash,
      prevent_answer_review: Boolean(cfg.preventAnswerReview),
      student_result_permission: String(
        cfg.studentResultPermission ?? existingAssign.student_result_permission
      ),
      result_release_mode: String(
        cfg.resultReleaseMode ?? existingAssign.result_release_mode
      ),
      result_release_at: (cfg.resultReleaseAt as string | null) ?? null,
      scoring_method: String(cfg.scoringMethod ?? existingAssign.scoring_method),
      audience_type: dbAudienceType,
      fullscreen_monitoring: Boolean(cfg.fullscreenMonitoring),
      solution_visible_to_students: Boolean(cfg.solutionVisibleToStudents ?? true),
      solution_video_url: draft.extensionsJson.solutionVideoUrl || null,
    })
    .eq("id", assignmentId);

  if (updateErr) {
    return { ok: false, status: 400, error: updateErr.message };
  }

  await admin.from("assignment_targets").delete().eq("assignment_id", assignmentId);
  if (dbAudienceType === "all_class") {
    await admin.from("assignment_targets").insert({
      school_id: schoolId,
      assignment_id: assignmentId,
      target_type: "class",
      class_id: classId,
    });
  } else if (selectedGroupIds.length > 0) {
    await admin.from("assignment_targets").insert(
      selectedGroupIds.map((group_id) => ({
        school_id: schoolId,
        assignment_id: assignmentId,
        target_type: "group",
        group_id,
      }))
    );
  } else if (selectedStudentIds.length > 0) {
    await admin.from("assignment_targets").insert(
      selectedStudentIds.map((student_id) => ({
        school_id: schoolId,
        assignment_id: assignmentId,
        target_type: "student",
        student_id,
      }))
    );
  }

  return {
    ok: true,
    assignmentId,
    redirectTo: `/teacher/classes/${classCode}/assignments?selected=${assignmentId}`,
  };
}
