import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AuthenticatedUserContext, CreationMode } from "@/types/database";

export function editorHrefForDraft(
  classCode: string,
  draftId: string,
  mode: CreationMode
): string {
  if (mode === "interactive_manual") {
    return `/teacher/classes/${classCode}/assignments/create/manual?draftId=${draftId}`;
  }
  if (mode === "original_document") {
    return `/teacher/classes/${classCode}/assignments/create/${draftId}/document-review`;
  }
  return `/teacher/classes/${classCode}/assignments/create/${draftId}/review`;
}

export async function ensureEditableDraftForAssignment(params: {
  user: AuthenticatedUserContext;
  classId: string;
  classCode: string;
  assignmentId: string;
}): Promise<{ draftId: string; creationMode: CreationMode; href: string } | null> {
  const { user, classId, classCode, assignmentId } = params;
  const schoolId = user.schoolId;
  if (!schoolId) return null;

  const supabase = await createSupabaseServerClient();
  const { data: assignment } = await supabase
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!assignment) return null;

  const mode: CreationMode =
    assignment.assignment_mode === "interactive_manual"
      ? "interactive_manual"
      : assignment.assignment_mode === "original_document"
        ? "original_document"
        : "interactive_import";

  const { data: existingDraft } = await supabase
    .from("assignment_drafts")
    .select("id, creation_mode")
    .eq("published_assignment_id", assignmentId)
    .eq("class_id", classId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingDraft) {
    const resolvedMode = (existingDraft.creation_mode as CreationMode) || mode;
    return {
      draftId: existingDraft.id,
      creationMode: resolvedMode,
      href: editorHrefForDraft(classCode, existingDraft.id, resolvedMode),
    };
  }

  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  const admin = hasServiceKey ? createSupabaseAdminClient() : supabase;
  const [{ data: files }, { data: targets }, { data: version }, { data: groups }, { data: questions }] =
    await Promise.all([
      admin.from("assignment_files").select("*").eq("assignment_id", assignmentId),
      admin.from("assignment_targets").select("*").eq("assignment_id", assignmentId),
      assignment.exam_version_id
        ? admin.from("exam_versions").select("*").eq("id", assignment.exam_version_id).maybeSingle()
        : Promise.resolve({ data: null }),
      assignment.exam_version_id
        ? admin
            .from("reading_groups")
            .select("*")
            .eq("exam_version_id", assignment.exam_version_id)
            .order("order_index")
        : Promise.resolve({ data: [] }),
      assignment.exam_version_id
        ? admin
            .from("questions")
            .select("*, question_options(*)")
            .eq("exam_version_id", assignment.exam_version_id)
            .order("order_index")
        : Promise.resolve({ data: [] }),
    ]);

  const toFileObj = (f: NonNullable<typeof files>[number]) => ({
    id: f.id,
    storageBucket: f.storage_bucket,
    storagePath: f.storage_path,
    fileName: f.file_name,
    mimeType: f.mime_type,
    fileSize: f.file_size,
    fileRole: f.file_role,
    audioOrder: f.audio_order ?? undefined,
    readingGroupId: f.reading_group_id ?? undefined,
  });

  const primarySource =
    (files ?? []).find((f) => f.file_role === "original_document") ??
    (files ?? []).find((f) => f.file_role === "import_source") ??
    null;

  const solutionFiles = (files ?? [])
    .filter((f) => f.file_role === "solution_file")
    .map(toFileObj);
  const listeningAudio = (files ?? [])
    .filter((f) => f.file_role === "listening_audio")
    .map(toFileObj);
  const supportingFiles = (files ?? [])
    .filter((f) => f.file_role === "supporting_attachment" || f.file_role === "attachment")
    .map(toFileObj);

  const selectedGroupIds = (targets ?? [])
    .filter((t) => t.target_type === "group" && t.group_id)
    .map((t) => t.group_id as string);
  const selectedStudentIds = (targets ?? [])
    .filter((t) => t.target_type === "student" && t.student_id)
    .map((t) => t.student_id as string);

  const configJson = {
    title: assignment.title,
    description: assignment.description ?? "",
    instructions: assignment.instructions ?? "",
    folderName: assignment.folder_name ?? null,
    isExam: assignment.assignment_kind === "exam",
    startsAt: assignment.starts_at,
    dueAt: assignment.due_at,
    isTimed: assignment.is_timed,
    durationMinutes: assignment.duration_minutes,
    maxAttempts: assignment.max_attempts,
    allowEarlySubmit: assignment.allow_early_submit,
    autoSubmitOnExpire: assignment.auto_submit_on_expire,
    allowLateSubmission: assignment.allow_late_submission,
    allowResubmission: assignment.allow_resubmission,
    shuffleQuestions: assignment.shuffle_questions,
    shuffleOptions: assignment.shuffle_options,
    passwordEnabled: assignment.password_enabled,
    preventAnswerReview: assignment.prevent_answer_review,
    studentResultPermission: assignment.student_result_permission,
    resultReleaseMode: assignment.result_release_mode,
    resultReleaseAt: assignment.result_release_at,
    scoringMethod: assignment.scoring_method,
    audienceType: assignment.audience_type,
    selectedGroupIds,
    selectedStudentIds,
    fullscreenMonitoring: assignment.fullscreen_monitoring,
    solutionVisibleToStudents: assignment.solution_visible_to_students,
    reviewPermissions: assignment.review_permissions ?? undefined,
    maxScore: version?.maximum_exact
      ? Number(version.maximum_exact.numerator) / Number(version.maximum_exact.denominator || 1)
      : 10,
  };

  const { data: createdDraft, error: draftErr } = await admin
    .from("assignment_drafts")
    .insert({
      school_id: schoolId,
      class_id: classId,
      teacher_id: user.id,
      creation_mode: mode,
      title: assignment.title,
      description: assignment.description,
      instructions: assignment.instructions,
      source_file: primarySource ? toFileObj(primarySource) : null,
      files_json: supportingFiles,
      solution_file: solutionFiles[0] ?? null,
      extensions_json: {
        solutionFiles,
        solutionVideoUrl: assignment.solution_video_url ?? "",
        listeningAudioFiles: listeningAudio,
      },
      config_json: configJson,
      published_assignment_id: assignmentId,
      status: "published",
    })
    .select("id")
    .single();

  if (draftErr || !createdDraft) {
    return null;
  }

  const groupIdMap = new Map<string, string>();
  for (const grp of groups ?? []) {
    const { data: clonedGrp } = await admin
      .from("reading_groups")
      .insert({
        school_id: schoolId,
        draft_id: createdDraft.id,
        title: grp.title,
        instructions: grp.instructions,
        passage_content: grp.passage_content,
        passage_text: grp.passage_text,
        passage_media: grp.passage_media,
        passage_type: grp.passage_type,
        order_index: grp.order_index,
        source_page: grp.source_page,
      })
      .select("id")
      .single();
    if (clonedGrp) {
      groupIdMap.set(grp.id, clonedGrp.id);
    }
  }

  for (const q of questions ?? []) {
    const { data: clonedQ } = await admin
      .from("questions")
      .insert({
        school_id: schoolId,
        draft_id: createdDraft.id,
        reading_group_id: q.reading_group_id ? (groupIdMap.get(q.reading_group_id) ?? null) : null,
        question_type: q.question_type,
        order_index: q.order_index,
        prompt_json: q.prompt_json,
        prompt_text: q.prompt_text,
        answer_key: q.answer_key,
        explanation_json: q.explanation_json,
        points: q.points,
        difficulty: q.difficulty,
        metadata: q.metadata,
        explanation_source: q.explanation_source,
        explanation_media: q.explanation_media,
        teacher_notes: q.teacher_notes,
      })
      .select("id")
      .single();

    if (clonedQ) {
      const opts = Array.isArray(q.question_options)
        ? (q.question_options as Array<{
            label: string | null;
            content_json: unknown;
            content_text: string | null;
            match_target: string | null;
            is_correct: boolean;
            order_index: number;
          }>)
        : [];
      if (opts.length > 0) {
        await admin.from("question_options").insert(
          opts.map((opt) => ({
            school_id: schoolId,
            question_id: clonedQ.id,
            label: opt.label,
            content_json: opt.content_json,
            content_text: opt.content_text,
            match_target: opt.match_target,
            is_correct: opt.is_correct,
            order_index: opt.order_index,
          }))
        );
      }
    }
  }

  return {
    draftId: createdDraft.id,
    creationMode: mode,
    href: editorHrefForDraft(classCode, createdDraft.id, mode),
  };
}
