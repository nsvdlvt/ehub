import { questionScore, parseDecimalToFraction, validateTotalScore, sumFractions, formatFractionAsDecimal, type ScoreSettings } from "@/features/grading/rational";
import crypto from "node:crypto";
import type {
  AssignmentDraftFileItem,
  AuthenticatedUserContext,
  CreationMode,
  DifficultyLevel,
  PassageType,
  QuestionType,
  RichTextDoc,
} from "@/types/database";
import type {
  ImportSettingsInput,
  StructuredExtractionOutput,
} from "@/features/imports/document-types";
import { DEFAULT_IMPORT_SETTINGS } from "@/features/imports/document-types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import {
  DEFAULT_DRAFT_CONFIG,
  DEFAULT_DRAFT_EXTENSIONS,
  type DraftConfigJson,
  type DraftExtensionsJson,
  type DraftSummaryRow,
  type HydratedAssignmentDraft,
  type HydratedDraftOption,
  type HydratedDraftQuestion,
  type HydratedDraftReadingGroup,
} from "@/lib/classes/draft-types";

export {
  DEFAULT_DRAFT_CONFIG,
  DEFAULT_DRAFT_EXTENSIONS,
  type DraftConfigJson,
  type DraftExtensionsJson,
  type DraftSummaryRow,
  type HydratedAssignmentDraft,
  type HydratedDraftOption,
  type HydratedDraftQuestion,
  type HydratedDraftReadingGroup,
};

export function normalizeDraftConfig(raw: unknown): DraftConfigJson {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<DraftConfigJson>;
  return {
    ...DEFAULT_DRAFT_CONFIG,
    ...input,
    allowedFileTypes: Array.isArray(input.allowedFileTypes)
      ? input.allowedFileTypes
      : DEFAULT_DRAFT_CONFIG.allowedFileTypes,
    targetStudentIds: Array.isArray(input.targetStudentIds)
      ? input.targetStudentIds
      : DEFAULT_DRAFT_CONFIG.targetStudentIds,
    targetGroupIds: Array.isArray(input.targetGroupIds)
      ? input.targetGroupIds
      : DEFAULT_DRAFT_CONFIG.targetGroupIds,
    passwordSet: Boolean(input.passwordSet || input.passwordHash),
  };
}

export function normalizeDraftExtensions(raw: unknown): DraftExtensionsJson {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<DraftExtensionsJson>;
  return {
    solutionFiles: Array.isArray(input.solutionFiles) ? input.solutionFiles : [],
    solutionVideoUrl: typeof input.solutionVideoUrl === "string" ? input.solutionVideoUrl : null,
    audioFiles: Array.isArray(input.audioFiles) ? input.audioFiles : [],
  };
}

export function normalizeImportSettings(raw: unknown): ImportSettingsInput {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<ImportSettingsInput>;
  return {
    ...DEFAULT_IMPORT_SETTINGS,
    ...input,
  };
}

function getStorageUrlClient(fallback: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    ? createSupabaseAdminClient()
    : fallback;
}

export async function refreshSignedUrlForFile(
  file: AssignmentDraftFileItem | null,
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<AssignmentDraftFileItem | null> {
  if (!file || !file.storagePath) return file;
  const client = getStorageUrlClient(supabase);
  const { data } = await client.storage
    .from(file.storageBucket || "assignment-files")
    .createSignedUrl(file.storagePath, 60 * 60 * 6);
  return {
    ...file,
    signedUrl: data?.signedUrl ?? file.signedUrl ?? null,
  };
}

export async function refreshSignedUrlsForFiles(
  files: AssignmentDraftFileItem[],
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<AssignmentDraftFileItem[]> {
  if (files.length === 0) return [];
  return Promise.all(
    files.map(async (f) => (await refreshSignedUrlForFile(f, supabase)) ?? f)
  );
}

export function richTextToPlainText(doc: RichTextDoc | null | undefined): string {
  if (!doc || typeof doc !== "object") return "";
  const chunks: string[] = [];
  const walk = (node: Record<string, unknown>) => {
    if (typeof node.text === "string") {
      chunks.push(node.text);
    }
    const attrs = node.attrs as Record<string, unknown> | undefined;
    if (node.type === "mathInline" || node.type === "mathBlock") {
      if (typeof attrs?.latex === "string") chunks.push(attrs.latex);
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        if (child && typeof child === "object") {
          walk(child as Record<string, unknown>);
        }
      }
      if (node.type === "paragraph" || node.type === "tableRow") {
        chunks.push("\n");
      }
    }
  };
  walk(doc);
  return chunks.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export async function assertTeacherClassPermission(
  user: AuthenticatedUserContext | null,
  classId: string
): Promise<{ ok: true; user: AuthenticatedUserContext } | { ok: false; error: string; status: number }> {
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return { ok: false, error: "Không có quyền truy cập", status: 403 };
  }
  const allowed = await canAccessClass(user, classId);
  if (!allowed) {
    return { ok: false, error: "Bạn không có quyền truy cập lớp học này.", status: 403 };
  }
  return { ok: true, user };
}

export async function listDraftsForClass(
  user: AuthenticatedUserContext,
  classId: string
): Promise<DraftSummaryRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data: rows } = await supabase
    .from("assignment_drafts")
    .select("id, title, creation_mode, status, updated_at, published_assignment_id, files_json")
    .eq("school_id", user.schoolId!)
    .eq("class_id", classId)
    .order("updated_at", { ascending: false })
    .limit(12);

  if (!rows || rows.length === 0) return [];

  const draftIds = rows.map((r) => r.id);
  const { data: qRows } = await supabase
    .from("questions")
    .select("draft_id")
    .in("draft_id", draftIds);

  const countMap = new Map<string, number>();
  for (const q of qRows ?? []) {
    if (q.draft_id) {
      countMap.set(q.draft_id, (countMap.get(q.draft_id) ?? 0) + 1);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    title: r.title || "Bản nháp chưa đặt tên",
    creationMode: r.creation_mode as CreationMode,
    status: (r.status as "draft" | "published") ?? "draft",
    updatedAt: r.updated_at,
    publishedAssignmentId: r.published_assignment_id ?? null,
    questionCount: countMap.get(r.id) ?? 0,
    fileCount: Array.isArray(r.files_json) ? r.files_json.length : 0,
  }));
}

export async function loadDraftForClass(
  user: AuthenticatedUserContext,
  classId: string,
  draftId: string,
  options?: { includeSecrets?: boolean }
): Promise<HydratedAssignmentDraft | null> {
  const supabase = await createSupabaseServerClient();
  const { data: draft } = await supabase
    .from("assignment_drafts")
    .select("*")
    .eq("id", draftId)
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!draft) return null;

  if (!isSchoolAdmin(user) && draft.teacher_id !== user.id) {
    // Allow teachers managing the class if class access already verified, or restrict to owner
    const access = await canAccessClass(user, classId);
    if (!access) return null;
  }

  const [{ data: rgRows }, { data: qRows }] = await Promise.all([
    supabase
      .from("reading_groups")
      .select("*")
      .eq("draft_id", draft.id)
      .order("order_index", { ascending: true }),
    supabase
      .from("questions")
      .select("*")
      .eq("draft_id", draft.id)
      .order("order_index", { ascending: true }),
  ]);

  const questionIds = (qRows ?? []).map((q) => q.id);
  const [{ data: optRows }, { data: keyRows }] =
    questionIds.length > 0
      ? await Promise.all([
          supabase
            .from("question_options")
            .select("*")
            .in("question_id", questionIds)
            .order("order_index", { ascending: true }),
          supabase
            .from("question_answer_keys")
            .select("*")
            .in("question_id", questionIds),
        ])
      : [{ data: [] }, { data: [] }];

  const optsByQ = new Map<string, HydratedDraftOption[]>();
  for (const o of optRows ?? []) {
    const list = optsByQ.get(o.question_id) ?? [];
    list.push({
      id: o.id,
      label: o.label,
      contentJson: (o.content_json as RichTextDoc) ?? { type: "doc", content: [] },
      contentText: o.content_text ?? "",
      matchTarget: o.match_target ?? null,
      isCorrect: Boolean(o.is_correct),
    });
    optsByQ.set(o.question_id, list);
  }

  const keyByQ = new Map<string, { detectionSource: string | null }>();
  for (const k of keyRows ?? []) {
    keyByQ.set(k.question_id, { detectionSource: k.detection_source ?? null });
  }

  const sourceFileRaw = (draft.source_file as AssignmentDraftFileItem | null) ?? null;
  const filesRaw = Array.isArray(draft.files_json)
    ? (draft.files_json as AssignmentDraftFileItem[])
    : [];
  const solutionRaw = (draft.solution_file as AssignmentDraftFileItem | null) ?? null;
  const extRaw = normalizeDraftExtensions(draft.extensions_json);

  const [sourceFile, filesJson, solutionFile, extSolutionFiles, extAudioFiles] =
    await Promise.all([
      refreshSignedUrlForFile(sourceFileRaw, supabase),
      refreshSignedUrlsForFiles(filesRaw, supabase),
      refreshSignedUrlForFile(solutionRaw, supabase),
      refreshSignedUrlsForFiles(extRaw.solutionFiles, supabase),
      refreshSignedUrlsForFiles(extRaw.audioFiles, supabase),
    ]);

  const readingGroups: HydratedDraftReadingGroup[] = (rgRows ?? []).map((rg) => ({
    id: rg.id,
    title: rg.title,
    instructions: rg.instructions ?? null,
    passageType: rg.passage_type as PassageType,
    passageContent: (rg.passage_content as RichTextDoc) ?? { type: "doc", content: [] },
    passageText: rg.passage_text ?? "",
    passageMedia: Array.isArray(rg.passage_media) ? rg.passage_media : [],
    orderIndex: rg.order_index ?? 0,
    sourcePage: rg.source_page ?? null,
  }));

  const questions: HydratedDraftQuestion[] = (qRows ?? []).map((q) => {
    const meta = (q.metadata && typeof q.metadata === "object" ? q.metadata : {}) as Record<
      string,
      unknown
    >;
    const keyRow = keyByQ.get(q.id);
    const explanationJson = (q.explanation_json as RichTextDoc | null) ?? null;
    return {
      id: q.id,
      readingGroupId: q.reading_group_id ?? null,
      questionType: q.question_type as QuestionType,
      orderIndex: q.order_index ?? 0,
      originalQuestionNumber:
        typeof meta.originalQuestionNumber === "number" ? meta.originalQuestionNumber : null,
      blankReference:
        typeof meta.blankReference === "string" ? meta.blankReference : null,
      promptJson: (q.prompt_json as RichTextDoc) ?? { type: "doc", content: [] },
      promptText: q.prompt_text ?? "",
      points: Number(q.points ?? 1),
      ...(meta.scoring as ScoreSettings),
      difficulty: (q.difficulty as DifficultyLevel) ?? "medium",
      options: optsByQ.get(q.id) ?? [],
      answerKey: (q.answer_key && typeof q.answer_key === "object" ? q.answer_key : {}) as Record<
        string,
        unknown
      >,
      detectedAnswerSource:
        keyRow?.detectionSource ??
        (typeof meta.detectedAnswerSource === "string" ? meta.detectedAnswerSource : null),
      explanationJson,
      explanationText: richTextToPlainText(explanationJson),
      explanationMedia: Array.isArray(q.explanation_media) ? q.explanation_media : [],
      explanationSource: q.explanation_source ?? null,
      explanationConfidence: q.explanation_confidence ?? null,
      teacherNotes: q.teacher_notes ?? null,
      sourceFile: q.source_file ?? null,
      sourcePage: q.source_page ?? null,
      rawOcrText: q.raw_ocr_text ?? null,
      extractionStatus:
        (q.extraction_status as "auto_extracted" | "needs_review" | "confirmed") ?? "confirmed",
      extractionConfidence:
        (q.extraction_confidence as "high" | "medium" | "low") ?? "high",
      metadata: meta,
    };
  });

  return {
    id: draft.id,
    schoolId: draft.school_id,
    classId: draft.class_id,
    teacherId: draft.teacher_id,
    creationMode: draft.creation_mode as CreationMode,
    title: draft.title ?? "",
    description: draft.description ?? null,
    instructions: draft.instructions ?? null,
    sourceFile,
    filesJson,
    solutionFile,
    extensionsJson: {
      solutionFiles: extSolutionFiles,
      solutionVideoUrl: extRaw.solutionVideoUrl,
      audioFiles: extAudioFiles,
    },
    importSettings: normalizeImportSettings(draft.import_settings),
    extractionMeta:
      draft.extraction_meta && typeof draft.extraction_meta === "object"
        ? (draft.extraction_meta as Record<string, unknown>)
        : {},
    configJson: (() => {
      const normalized = normalizeDraftConfig(draft.config_json);
      if (options?.includeSecrets) return normalized;
      return {
        ...normalized,
        passwordHash: null,
        passwordSet: Boolean(normalized.passwordHash),
      };
    })(),
    publishedAssignmentId: draft.published_assignment_id ?? null,
    status: (draft.status as "draft" | "published") ?? "draft",
    createdAt: draft.created_at,
    updatedAt: draft.updated_at,
    readingGroups,
    questions,
  };
}

export async function createEmptyDraft(params: {
  user: AuthenticatedUserContext;
  classId: string;
  creationMode: CreationMode;
  title?: string;
  description?: string | null;
  instructions?: string | null;
  sourceFile?: AssignmentDraftFileItem | null;
  filesJson?: AssignmentDraftFileItem[];
  solutionFile?: AssignmentDraftFileItem | null;
  importSettings?: Partial<ImportSettingsInput>;
  configJson?: Partial<DraftConfigJson>;
}): Promise<{ id: string } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("assignment_drafts")
    .insert({
      school_id: params.user.schoolId!,
      class_id: params.classId,
      teacher_id: params.user.id,
      creation_mode: params.creationMode,
      title: params.title ?? "",
      description: params.description ?? null,
      instructions: params.instructions ?? null,
      source_file: params.sourceFile ?? null,
      files_json: params.filesJson ?? [],
      solution_file: params.solutionFile ?? null,
      import_settings: normalizeImportSettings(params.importSettings),
      config_json: normalizeDraftConfig(params.configJson),
      status: "draft",
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Không thể tạo bản nháp bài tập." };
  }
  return { id: data.id };
}

function buildOptionAnswerKeyPayload(
  questionType: QuestionType,
  insertedOptions: Array<{ id: string; label: string; contentText: string; isCorrect: boolean }>,
  existingAnswerKey: Record<string, unknown>
): {
  answerKey: Record<string, unknown>;
  correctOptionIds: string[];
  answerValue: string | null;
} {
  const correctOpts = insertedOptions.filter((o) => o.isCorrect);
  const correctIds = correctOpts.map((o) => o.id);

  if (questionType === "single_choice") {
    return {
      answerKey: correctIds[0] ? { correct_option_id: correctIds[0] } : {},
      correctOptionIds: correctIds.slice(0, 1),
      answerValue: correctOpts[0]?.label ?? null,
    };
  }
  if (questionType === "multiple_choice") {
    return {
      answerKey:
        correctIds.length > 0 ? { correct_option_ids: correctIds } : {},
      correctOptionIds: correctIds,
      answerValue: correctOpts.map((o) => o.label).join(","),
    };
  }
  if (questionType === "true_false") {
    const selectedOption = correctOpts[0];
    const val = selectedOption
      ? /^(?:đúng|true)$/iu.test(selectedOption.contentText.trim())
        ? true
        : /^(?:sai|false)$/iu.test(selectedOption.contentText.trim())
          ? false
          : /^(?:đúng|true|a)$/iu.test(selectedOption.label)
      : existingAnswerKey.boolean_value;
    return {
      answerKey:
        typeof val === "boolean" ? { boolean_value: val } : {},
      correctOptionIds: correctIds,
      answerValue: typeof val === "boolean" ? String(val) : null,
    };
  }
  if (questionType === "fill_in_blank" || questionType === "short_answer") {
    const accepted = Array.isArray(existingAnswerKey.accepted_answers)
      ? existingAnswerKey.accepted_answers
      : [];
    return {
      answerKey: existingAnswerKey,
      correctOptionIds: [],
      answerValue: accepted.length > 0 ? accepted.join(" | ") : null,
    };
  }
  return {
    answerKey: existingAnswerKey,
    correctOptionIds: correctIds,
    answerValue: null,
  };
}

export async function replaceDraftQuestionsAndReadingGroups(params: {
  schoolId: string;
  draftId: string;
  extractionUpdate?: {
    source_file: AssignmentDraftFileItem;
    import_settings: ImportSettingsInput;
    extraction_meta: Record<string, unknown>;
  };
  expectedUpdatedAt?: string;
  readingGroups: Array<{
    id: string;
    title: string;
    instructions?: string | null;
    passageType: PassageType;
    passageContent: RichTextDoc;
    passageText: string;
    passageMedia?: Array<Record<string, unknown>>;
    orderIndex: number;
    sourcePage?: number | null;
  }>;
  questions: Array<{
    id?: string;
    originalQuestionNumber?: number | null;
    blankReference?: string | null;
    readingGroupId?: string | null;
    questionType: QuestionType;
    orderIndex?: number;
    promptJson: RichTextDoc;
    promptText: string;
    points: number; exactScore?: ScoreSettings["exactScore"]; weight?: string; locked?: boolean; scoreTarget?: string;
    difficulty?: DifficultyLevel;
    options: Array<{
      id?: string;
      label: string;
      contentJson: RichTextDoc;
      contentText: string;
      matchTarget?: string | null;
      isCorrect: boolean;
    }>;
    answerKey?: Record<string, unknown>;
    detectedAnswerSource?: string | null;
    explanationJson?: RichTextDoc | null;
    explanationMedia?: Array<Record<string, unknown>>;
    explanationSource?: string | null;
    explanationConfidence?: string | null;
    teacherNotes?: string | null;
    sourceFile?: string | null;
    sourcePage?: number | null;
    rawOcrText?: string | null;
    extractionStatus?: "auto_extracted" | "needs_review" | "confirmed";
    extractionConfidence?: "high" | "medium" | "low";
    metadata?: Record<string, unknown>;
  }>;
}): Promise<{ ok: true } | { error: string }> {
  const supabase = await createSupabaseServerClient();

  const existingUuid = (id?: string) =>
    id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : crypto.randomUUID();
  const rgIdMap = new Map<string, string>();
  const readingGroups = params.readingGroups.map((rg, idx) => {
    const id = existingUuid(rg.id);
    rgIdMap.set(rg.id, id);
    return {
      id,
      title: rg.title || `Bài đọc ${idx + 1}`,
      instructions: rg.instructions ?? null,
      passage_content: rg.passageContent,
      passage_text: rg.passageText,
      passage_media: rg.passageMedia ?? [],
      passage_type: rg.passageType ?? "comprehension",
      order_index: rg.orderIndex ?? idx,
      source_page: rg.sourcePage ?? null,
    };
  });

  const questions = params.questions.map((q, idx) => {
    const mappedGroupId = q.readingGroupId ? rgIdMap.get(q.readingGroupId) ?? null : null;
    const questionId = existingUuid(q.id);
    const allocatedOptions = q.options.map((opt, oIdx) => ({
      id: existingUuid(opt.id),
      question_id: questionId,
      label: opt.label,
      content_json: opt.contentJson,
      content_text: opt.contentText,
      match_target: opt.matchTarget ?? null,
      is_correct: Boolean(opt.isCorrect),
      order_index: oIdx,
    }));

    const normalizedAnswers = buildOptionAnswerKeyPayload(
      q.questionType,
      allocatedOptions.map((o) => ({
        id: o.id,
        label: o.label,
        contentText: o.content_text,
        isCorrect: o.is_correct,
      })),
      q.answerKey ?? {}
    );

    const question = {
      id: questionId,
      reading_group_id: mappedGroupId,
      question_type: q.questionType,
      order_index: idx,
      prompt_json: q.promptJson,
      prompt_text: q.promptText,
      answer_key: normalizedAnswers.answerKey,
      explanation_json: q.explanationJson ?? null,
      explanation_media: q.explanationMedia ?? [],
      explanation_source: q.explanationSource ?? null,
      explanation_confidence: q.explanationConfidence ?? null,
      teacher_notes: q.teacherNotes ?? null,
      points: Number(formatFractionAsDecimal(questionScore(q),10)),
      difficulty: q.difficulty ?? "medium",
      tags: [],
      metadata: {
        ...(q.metadata ?? {}),
        ...(q.originalQuestionNumber !== undefined
          ? { originalQuestionNumber: q.originalQuestionNumber }
          : {}),
        ...(q.blankReference !== undefined ? { blankReference: q.blankReference } : {}),
        ...(q.detectedAnswerSource ? { detectedAnswerSource: q.detectedAnswerSource } : {}),
        scoring: { exactScore: questionScore(q), weight:q.weight, locked:q.locked, scoreTarget:q.scoreTarget },
      },
      source_file: q.sourceFile ?? null,
      source_page: q.sourcePage ?? null,
      raw_ocr_text: q.rawOcrText ?? null,
      extraction_status: q.extractionStatus ?? "confirmed",
      extraction_confidence: q.extractionConfidence ?? "high",
    };

    return {
      question,
      options: allocatedOptions,
      key: {
        question_id: questionId,
        correct_option_ids: normalizedAnswers.correctOptionIds,
        answer_value: normalizedAnswers.answerValue,
        answer_type: q.questionType,
        detection_source: q.detectedAnswerSource ?? null,
      },
    };
  });

  const { error } = await supabase.rpc("replace_assignment_draft_content", {
    p_draft_id: params.draftId,
    p_school_id: params.schoolId,
    p_reading_groups: readingGroups,
    p_questions: questions.map((item) => item.question),
    p_options: questions.flatMap((item) => item.options),
    p_answer_keys: questions.map((item) => item.key),
    p_extraction: params.extractionUpdate ?? null,
    p_expected_updated_at: params.expectedUpdatedAt ?? null,
  });
  if (error) return { error: error.message };

  return { ok: true };
}

export async function saveExtractionOutputToDraft(params: {
  schoolId: string;
  draftId: string;
  sourceFile: AssignmentDraftFileItem;
  expectedUpdatedAt?: string;
  extraction: StructuredExtractionOutput;
  importSettings: ImportSettingsInput;
  notice: string;
  providerName: string;
}): Promise<{ ok: true } | { error: string }> {
  const supabase = await createSupabaseServerClient();

  const { questions, readingGroups } = params.extraction;
  // Namespace source-order IDs by draft and upload so retrying the same extraction
  // preserves associations without sharing database keys across different drafts.
  const extractionId = (kind: string, position: string | number) => {
    const hash = crypto.createHash("sha256")
      .update(JSON.stringify([params.draftId, params.sourceFile.id, kind, position]))
      .digest("hex");
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  };
  const groupIds = new Map(readingGroups.map((group, index) => [group.tempId, extractionId("group", index)]));
  const questionIds = new Map(questions.map((question, index) => [question.tempId, extractionId("question", index)]));
  const outline = params.extraction.documentOutline?.map((node) => ({
    ...node,
    id: groupIds.get(node.id) ?? questionIds.get(node.id) ?? node.id,
  })) ?? [];
  const unmatchedOptionSets = params.extraction.unmatchedOptionSets?.map((set) => ({
    ...set,
    readingGroupTempId: set.readingGroupTempId ? groupIds.get(set.readingGroupTempId) ?? null : null,
  })) ?? [];
  const extractionTimestamp = new Date().toISOString();
  const replaceRes = await replaceDraftQuestionsAndReadingGroups({
    schoolId: params.schoolId,
    draftId: params.draftId,
    expectedUpdatedAt: params.expectedUpdatedAt,
    extractionUpdate: {
      source_file: params.sourceFile,
      import_settings: params.importSettings,
      extraction_meta: {
        providerName: params.providerName,
        notice: params.notice,
        rawText: params.extraction.rawText,
        warnings: params.extraction.warnings,
        unmatchedOptionSets,
        unclassifiedBlocks: params.extraction.unclassifiedBlocks ?? [],
        documentOutline: outline,
        validationSummary: params.extraction.validationSummary ?? null,
        templateApplied: params.extraction.templateApplied ?? null,
        supplementaryNotes: params.extraction.supplementaryNotes ?? {
          vocabularyNotes: [],
          translations: [],
          teacherNotes: [],
        },
        extractedQuestionCount: params.extraction.questions.length,
        extractedReadingGroupCount: params.extraction.readingGroups.length,
        extractedAt: extractionTimestamp,
      },
    },
    readingGroups: readingGroups.map((rg) => ({
      id: groupIds.get(rg.tempId)!,
      title: rg.title,
      instructions: rg.instructions,
      passageType: rg.passageType,
      passageContent: rg.passageContent,
      passageText: rg.passageText,
      passageMedia: rg.passageMedia as unknown as Array<Record<string, unknown>>,
      orderIndex: rg.orderIndex,
      sourcePage: rg.sourcePage,
    })),
    questions: questions.map((q, idx) => ({
      id: questionIds.get(q.tempId),
      readingGroupId: q.readingGroupTempId ? groupIds.get(q.readingGroupTempId) ?? null : null,
      questionType: q.questionType,
      orderIndex: idx,
      promptJson: q.promptJson,
      promptText: q.promptText,
      points: q.points,
      options: q.options.map((opt, optionIndex) => ({
        id: extractionId("option", `${idx}:${optionIndex}`),
        label: opt.label,
        contentJson: opt.contentJson,
        contentText: opt.contentText,
        isCorrect: opt.isCorrect,
      })),
      detectedAnswerSource: q.detectedAnswerSource ?? null,
      explanationJson: q.explanationContent,
      explanationMedia: q.explanationMedia as unknown as Array<Record<string, unknown>>,
      explanationSource: q.explanationSource ?? null,
      explanationConfidence: q.explanationConfidence ?? null,
      sourceFile: params.sourceFile.fileName,
      sourcePage: q.sourcePage,
      rawOcrText: q.rawOcrText,
      extractionStatus: q.extractionStatus,
      extractionConfidence: q.extractionConfidence,
      originalQuestionNumber: q.originalQuestionNumber ?? q.questionNumber ?? null,
      blankReference: q.blankReference ?? null,
      metadata: {
        warnings: q.warnings,
        originalQuestionNumber: q.originalQuestionNumber ?? q.questionNumber ?? null,
        originalLabel: q.originalLabel ?? null,
        sectionId: q.sectionId ?? null,
        blankReference: q.blankReference ?? null,
        paragraphReference: q.paragraphReference ?? null,
        statements: q.statements ?? null,
        sentenceOrdering: q.sentenceOrdering ?? false,
        confidenceScore: q.confidenceScore ?? null,
        sourceLocation: q.sourceLocation ?? null,
      },
    })),
  });

  if ("error" in replaceRes) return replaceRes;

  // Record structured DocumentExtraction + ExtractedComponent audit trail (non-blocking if tables absent in older envs)
  try {
    const hasNeedsReview =
      params.extraction.questions.some((q) => q.extractionStatus === "needs_review") ||
      (params.extraction.unclassifiedBlocks?.length ?? 0) > 0;
    const { data: extRow } = await supabase
      .from("document_extractions")
      .insert({
        school_id: params.schoolId,
        draft_id: params.draftId,
        source_file_id: params.sourceFile.id,
        extraction_method: params.importSettings.extractionMethod ?? "automatic",
        template_id:
          params.importSettings.extractionMethod === "template"
            ? params.importSettings.templateId ?? null
            : null,
        status:
          params.extraction.questions.length === 0
            ? "partial"
            : hasNeedsReview
              ? "needs_review"
              : "completed",
        provider_name: params.providerName,
        extracted_at: extractionTimestamp,
        validation_summary: params.extraction.validationSummary ?? {},
        document_outline: outline,
      })
      .select("id")
      .single();

    if (extRow?.id) {
      const components: Array<Record<string, unknown>> = [];
      for (const rg of params.extraction.readingGroups) {
        components.push({
          school_id: params.schoolId,
          extraction_id: extRow.id,
          component_type: "reading_group",
          target_id: groupIds.get(rg.tempId),
          source_page: rg.sourcePage,
          source_location: { page: rg.sourcePage },
          confidence: "high",
          review_status: "auto_extracted",
          raw_text: rg.passageText.slice(0, 2000),
          metadata: { title: rg.title, passageType: rg.passageType },
        });
      }
      for (const q of params.extraction.questions) {
        components.push({
          school_id: params.schoolId,
          extraction_id: extRow.id,
          component_type: "question",
          target_id: questionIds.get(q.tempId),
          source_page: q.sourcePage,
          source_location: q.sourceLocation ?? { page: q.sourcePage },
          confidence: q.extractionConfidence,
          review_status: q.extractionStatus,
          raw_text: q.rawOcrText.slice(0, 2000),
          metadata: {
            questionType: q.questionType,
            originalQuestionNumber: q.originalQuestionNumber ?? null,
            confidenceScore: q.confidenceScore ?? null,
          },
        });
      }
      for (const ub of params.extraction.unclassifiedBlocks ?? []) {
        components.push({
          school_id: params.schoolId,
          extraction_id: extRow.id,
          component_type: "unclassified",
          target_id: ub.id,
          source_page: ub.pageNumber,
          source_location: { page: ub.pageNumber, blockIndex: ub.blockIndex },
          confidence: "low",
          review_status: "needs_review",
          raw_text: ub.rawText.slice(0, 2000),
          metadata: { reason: ub.reason },
        });
      }
      if (components.length > 0) {
        await supabase.from("extracted_components").insert(components);
      }
    }
  } catch {
    // Non-blocking audit logging
  }

  return { ok: true };
}

export async function publishDraftToAssignment(params: {
  user: AuthenticatedUserContext;
  classId: string;
  draftId: string;
  action: "draft" | "publish" | "schedule";
  scheduledPublishAt?: string | null;
}): Promise<{ assignmentId: string } | { error: string; status: number }> {
  const { user, classId, draftId, action, scheduledPublishAt } = params;
  const draft = await loadDraftForClass(user, classId, draftId, { includeSecrets: true });
  if (!draft) {
    return { error: "Không tìm thấy bản nháp bài tập.", status: 404 };
  }

  const cfg = draft.configJson;
  const title = draft.title.trim();
  if (!title) {
    return { error: "Vui lòng nhập tiêu đề bài tập trước khi xuất bản.", status: 400 };
  }

  if (!Number.isInteger(Number(cfg.maxAttempts)) || Number(cfg.maxAttempts) < 1) {
    return { error: "Số lần làm bài phải là số nguyên dương lớn hơn hoặc bằng 1.", status: 400 };
  }

  if (cfg.passwordEnabled && !cfg.passwordHash) {
    return { error: "Bạn đã bật mật khẩu bài thi nhưng chưa đặt mật khẩu.", status: 400 };
  }

  if (cfg.resultReleaseMode === "after_deadline" && !cfg.dueAt) return {error:"Cần chọn hạn nộp.",status:400};
  if (cfg.resultReleaseMode === "scheduled" && !cfg.resultReleaseAt) {
    return { error: "Vui lòng chọn thời điểm công bố kết quả cho chế độ hẹn giờ.", status: 400 };
  }

  const isDocumentMode = draft.creationMode === "original_document";

  if (!isDocumentMode && draft.questions.length === 0) {
    return { error: "Bài tập cần có ít nhất 1 câu hỏi trước khi xuất bản.", status: 400 };
  }

  if (isDocumentMode) {
    const hasMainDoc = draft.filesJson.some((f) => f.fileRole === "original_document");
    if (!hasMainDoc && draft.filesJson.length === 0) {
      return {
        error: "Vui lòng tải lên ít nhất một file đề gốc trước khi xuất bản.",
        status: 400,
      };
    }
  }

  if (action === "schedule" && !scheduledPublishAt && !cfg.startsAt) {
    return {
      error: "Vui lòng chọn thời gian mở bài khi sử dụng chế độ lên lịch xuất bản.",
      status: 400,
    };
  }

  const supabase = await createSupabaseServerClient();
  const isPublishedStatus = action === "publish" || action === "schedule";
  const effectiveStartsAt =
    action === "schedule"
      ? scheduledPublishAt || cfg.startsAt
      : cfg.startsAt;

  let examId: string | null = null;
  let examVersionId: string | null = null;

  if (!isDocumentMode) {
    const invalidKey=draft.questions.findIndex(q=>{
      const count=q.options.filter(o=>o.isCorrect).length;
      if(q.questionType==="single_choice") return count!==1;
      if(q.questionType==="multiple_choice") return count===0;
      if(q.questionType==="true_false") return count!==1 && typeof q.answerKey.boolean_value!=="boolean";
      return false;
    });
    if(action!=="draft" && invalidKey>=0) return {error:"Kiểm tra đáp án câu "+(invalidKey+1)+" trước khi giao bài.",status:400};
    const scores = draft.questions.map(questionScore);
    const target = draft.questions.find(q=>q.scoreTarget)?.scoreTarget;
    const maximum = target ? parseDecimalToFraction(target) : sumFractions(scores);
    if (!validateTotalScore(scores,maximum)) return {error:"Tổng điểm từng câu không khớp. Hãy phân phối lại điểm.",status:400};
    const totalPoints = formatFractionAsDecimal(maximum,10);

    const { data: newExam, error: examErr } = await supabase
      .from("exams")
      .insert({
        school_id: user.schoolId!,
        class_id: classId,
        owner_id: user.id,
        title,
        description: draft.description,
        instructions: draft.instructions,
        default_duration_minutes: cfg.durationMinutes,
        total_points: totalPoints,
        status: isPublishedStatus ? "published" : "draft",
      })
      .select("id")
      .single();

    if (examErr || !newExam) {
      return {
        error: examErr?.message ?? "Không thể khởi tạo dữ liệu bài tập.",
        status: 400,
      };
    }

    const { data: newVer, error: verErr } = await supabase
      .from("exam_versions")
      .insert({
        school_id: user.schoolId!,
        exam_id: newExam.id,
        version_number: 1,
        title,
        instructions: draft.instructions,
        total_points: totalPoints,
        maximum_exact: maximum,
        is_locked: false,
        created_by: user.id,
      })
      .select("id")
      .single();

    if (verErr || !newVer) {
      return {
        error: verErr?.message ?? "Không thể tạo phiên bản câu hỏi.",
        status: 400,
      };
    }

    if (draft.readingGroups.length > 0) {
      await supabase
        .from("reading_groups")
        .update({ exam_version_id: newVer.id })
        .eq("draft_id", draft.id)
        .eq("school_id", user.schoolId!);
    }

    const { error: linkQErr } = await supabase
      .from("questions")
      .update({
        exam_id: newExam.id,
        exam_version_id: newVer.id,
      })
      .eq("draft_id", draft.id)
      .eq("school_id", user.schoolId!);

    if (linkQErr) {
      return { error: linkQErr.message, status: 400 };
    }

    await supabase
      .from("exams")
      .update({ current_version_id: newVer.id })
      .eq("id", newExam.id);

    if (isPublishedStatus) {
      await supabase
        .from("exam_versions")
        .update({ is_locked: true, locked_at: new Date().toISOString() })
        .eq("id", newVer.id);
    }

    examId = newExam.id;
    examVersionId = newVer.id;
  }

  const legacyVisibility = (() => {
    if (cfg.studentResultPermission==="none" || cfg.resultReleaseMode === "scheduled" || cfg.resultReleaseMode==="after_deadline" || cfg.resultReleaseMode === "after_teacher_release") return "manual_release" as const;
    if (
      cfg.studentResultPermission === "score_and_answers" ||
      cfg.studentResultPermission === "score_answers_and_explanations"
    ) {
      return "immediate_with_answers" as const;
    }
    return cfg.resultVisibility;
  })();

  const assignmentStatus = isPublishedStatus ? "published" : "draft";
  const assignmentPayload = {
    school_id: user.schoolId!,
    class_id: classId,
    assignment_kind: cfg.assignmentKind,
    assignment_mode: draft.creationMode,
    exam_id: examId,
    exam_version_id: examVersionId,
    teacher_id: user.id,
    title,
    description: draft.description,
    instructions: draft.instructions,
    starts_at: effectiveStartsAt || null,
    due_at: cfg.dueAt || null,
    is_timed: cfg.isTimed,
    duration_minutes: cfg.durationMinutes,
    max_attempts: Number(cfg.maxAttempts),
    allow_early_submit: cfg.allowEarlySubmit,
    auto_submit_on_expire: cfg.autoSubmitOnExpire,
    allow_late_submission: cfg.allowLateSubmission,
    allow_resubmission: cfg.allowResubmission,
    max_files: cfg.maxFiles,
    max_file_size_mb: cfg.maxFileSizeMb,
    allowed_file_types: cfg.allowedFileTypes,
    shuffle_questions: cfg.shuffleQuestions,
    shuffle_options: cfg.shuffleOptions,
    ...(cfg.groupShuffle ? { group_shuffle: cfg.groupShuffle } : {}),
    result_visibility: legacyVisibility,
    show_feedback: cfg.showFeedback,
    solution_visible_to_students:
      cfg.solutionVisibleToStudents ||
      cfg.studentResultPermission === "score_answers_and_explanations",
    scheduled_publish_at: action === "schedule" ? effectiveStartsAt : null,
    password_enabled: Boolean(cfg.passwordEnabled),
    password_hash: cfg.passwordEnabled ? cfg.passwordHash : null,
    prevent_answer_review: Boolean(cfg.preventAnswerReview),
    review_permissions: cfg.reviewPermissions??{},
    student_result_permission: cfg.studentResultPermission,
    result_release_mode: cfg.resultReleaseMode === "after_deadline" ? "scheduled" : cfg.resultReleaseMode,
    result_release_at:
      cfg.resultReleaseMode === "after_deadline" ? cfg.dueAt : cfg.resultReleaseMode === "scheduled" ? cfg.resultReleaseAt : null,
    scoring_method: cfg.scoringMethod,
    audience_type: cfg.audienceType,
    fullscreen_monitoring: Boolean(cfg.fullscreenMonitoring),
    monitoring_throttle_seconds: Math.max(5, Number(cfg.monitoringThrottleSeconds || 30)),
    solution_video_url: draft.extensionsJson.solutionVideoUrl || null,
    status: assignmentStatus,
    published_at: isPublishedStatus ? new Date().toISOString() : null,
  };

  let assignmentId: string;
  if (draft.publishedAssignmentId) {
    assignmentId = draft.publishedAssignmentId;
    const { error: updAssignErr } = await supabase
      .from("assignments")
      .update(assignmentPayload)
      .eq("id", assignmentId)
      .eq("class_id", classId);
    if (updAssignErr) {
      return { error: updAssignErr.message, status: 400 };
    }
    await supabase.from("assignment_files").delete().eq("assignment_id", assignmentId);
    await supabase.from("assignment_targets").delete().eq("assignment_id", assignmentId);
  } else {
    const { data: createdAssign, error: insAssignErr } = await supabase
      .from("assignments")
      .insert(assignmentPayload)
      .select("id")
      .single();
    if (insAssignErr || !createdAssign) {
      return {
        error: insAssignErr?.message ?? "Không thể lưu bài tập.",
        status: 400,
      };
    }
    assignmentId = createdAssign.id;
  }

  // Persist associated files (source file, main/supporting docs, solution file)
  const filesToInsert: Array<{
    audio_order?: number;
    reading_group_id?: string | null;
    school_id: string;
    assignment_id: string;
    uploaded_by: string;
    storage_bucket: string;
    storage_path: string;
    file_name: string;
    mime_type: string;
    file_size: number;
    file_role: string;
  }> = [];

  if (draft.sourceFile) {
    filesToInsert.push({
      school_id: user.schoolId!,
      assignment_id: assignmentId,
      uploaded_by: user.id,
      storage_bucket: draft.sourceFile.storageBucket || "assignment-files",
      storage_path: draft.sourceFile.storagePath,
      file_name: draft.sourceFile.fileName,
      mime_type: draft.sourceFile.mimeType,
      file_size: draft.sourceFile.fileSize,
      file_role: "import_source",
    });
  }

  for (const f of draft.filesJson) {
    filesToInsert.push({
      school_id: user.schoolId!,
      assignment_id: assignmentId,
      uploaded_by: user.id,
      storage_bucket: f.storageBucket || "assignment-files",
      storage_path: f.storagePath,
      file_name: f.fileName,
      mime_type: f.mimeType,
      file_size: f.fileSize,
      file_role: f.fileRole || "original_document",
    });
  }

  if (draft.solutionFile) {
    filesToInsert.push({
      school_id: user.schoolId!,
      assignment_id: assignmentId,
      uploaded_by: user.id,
      storage_bucket: draft.solutionFile.storageBucket || "assignment-files",
      storage_path: draft.solutionFile.storagePath,
      file_name: draft.solutionFile.fileName,
      mime_type: draft.solutionFile.mimeType,
      file_size: draft.solutionFile.fileSize,
      file_role: "solution_file",
    });
  }

  for (const sf of draft.extensionsJson.solutionFiles) {
    filesToInsert.push({
      school_id: user.schoolId!,
      assignment_id: assignmentId,
      uploaded_by: user.id,
      storage_bucket: sf.storageBucket || "assignment-files",
      storage_path: sf.storagePath,
      file_name: sf.fileName,
      mime_type: sf.mimeType,
      file_size: sf.fileSize,
      file_role: "solution_file",
    });
  }

  for (const [audioOrder, af] of draft.extensionsJson.audioFiles.entries()) {
    filesToInsert.push({
      school_id: user.schoolId!,
      assignment_id: assignmentId,
      uploaded_by: user.id,
      storage_bucket: af.storageBucket || "assignment-files",
      storage_path: af.storagePath,
      file_name: af.fileName,
      mime_type: af.mimeType,
      file_size: af.fileSize,
      file_role: "listening_audio",
      audio_order: audioOrder,
      reading_group_id: draft.readingGroups.some((group) => group.id === af.readingGroupId) ? af.readingGroupId : null,
    });
  }

  if (filesToInsert.length > 0) {
    const { error: fileErr } = await supabase.from("assignment_files").insert(filesToInsert);
    if (fileErr) return { error: fileErr.message, status: 400 };
  }

  // Assignment targets scoped strictly to class members or verified class study groups
  const { data: classMembers } = await supabase
    .from("class_members")
    .select("student_id")
    .eq("school_id", user.schoolId!)
    .eq("status", "active")
    .eq("class_id", classId);

  const memberIds = new Set((classMembers ?? []).map((m) => m.student_id));
  const targetedStudents = cfg.targetStudentIds.filter((sid) => memberIds.has(sid));

  let validGroupIds: string[] = [];
  let groupStudentIds: string[] = [];
  if (cfg.audienceType === "selected_groups") {
    if (cfg.targetGroupIds.length === 0) {
      return {
        error: "Vui lòng chọn ít nhất một nhóm học tập hoặc chuyển về Tất cả học sinh lớp.",
        status: 400,
      };
    }
    const { data: verifiedGroups } = await supabase
      .from("class_study_groups")
      .select("id")
      .eq("class_id", classId)
      .eq("school_id", user.schoolId!)
      .in("id", cfg.targetGroupIds);
    validGroupIds = (verifiedGroups ?? []).map((g) => g.id);
    if (validGroupIds.length === 0) {
      return {
        error: "Nhóm học tập đã chọn không hợp lệ hoặc không thuộc lớp này.",
        status: 400,
      };
    }
    const { data: gMembers } = await supabase
      .from("class_study_group_members")
      .select("student_id")
      .in("group_id", validGroupIds);
    groupStudentIds = Array.from(
      new Set((gMembers ?? []).map((m) => m.student_id).filter((sid) => memberIds.has(sid)))
    );
  }

  const targetRows: Array<{
    school_id: string;
    assignment_id: string;
    target_type: "class" | "student" | "group";
    class_id: string | null;
    student_id: string | null;
    group_id: string | null;
  }> =
    cfg.audienceType === "selected_groups" && validGroupIds.length > 0
      ? validGroupIds.map((gid) => ({
          school_id: user.schoolId!,
          assignment_id: assignmentId,
          target_type: "group" as const,
          class_id: null,
          student_id: null,
          group_id: gid,
        }))
      : targetedStudents.length > 0
        ? targetedStudents.map((sid) => ({
            school_id: user.schoolId!,
            assignment_id: assignmentId,
            target_type: "student" as const,
            class_id: null,
            student_id: sid,
            group_id: null,
          }))
        : [
            {
              school_id: user.schoolId!,
              assignment_id: assignmentId,
              target_type: "class" as const,
              class_id: classId,
              student_id: null,
              group_id: null,
            },
          ];

  const { error: tErr } = await supabase.from("assignment_targets").insert(targetRows);
  if (tErr) return { error: tErr.message, status: 400 };

  const studentList =
    cfg.audienceType === "selected_groups"
      ? groupStudentIds
      : targetedStudents.length > 0
        ? targetedStudents
        : Array.from(memberIds);
  const hasServiceKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  if (studentList.length > 0 && hasServiceKey) {
    const admin = createSupabaseAdminClient();
    await admin.from("assignment_student_status").upsert(
      studentList.map((sid) => ({
        school_id: user.schoolId!,
        assignment_id: assignmentId,
        student_id: sid,
        status: "not_started",
      })),
      { onConflict: "assignment_id,student_id" }
    );

    if (assignmentStatus === "published") {
      const { data: clsRow } = await admin
        .from("classes")
        .select("code")
        .eq("id", classId)
        .maybeSingle();
      const classSlug = clsRow?.code ?? classId;
      const { data: notif } = await admin
        .from("notifications")
        .insert({
          school_id: user.schoolId!,
          actor_id: user.id,
          type: "assignment_published",
          title: `Bài tập mới: ${title}`,
          body: cfg.isTimed
            ? `Thời lượng: ${cfg.durationMinutes} phút. Mở trong lớp học để làm bài.`
            : "Bài tập mới trong lớp. Mở trong lớp học để xem và nộp bài.",
          link: `/student/classes/${classSlug}/assignments/${assignmentId}`,
        })
        .select("id")
        .single();

      if (notif) {
        await admin.from("user_notifications").insert(
          studentList.map((sid) => ({
            school_id: user.schoolId!,
            notification_id: notif.id,
            user_id: sid,
          }))
        );
      }
    }
  }

  await supabase
    .from("assignment_drafts")
    .update({
      published_assignment_id: assignmentId,
      status: isPublishedStatus ? "published" : "draft",
    })
    .eq("id", draft.id);

  await supabase.from("audit_logs").insert({
    school_id: user.schoolId!,
    actor_id: user.id,
    action: isPublishedStatus ? "assignment.published" : "assignment.draft_saved",
    entity_type: "assignment",
    entity_id: assignmentId,
    metadata: { title, creation_mode: draft.creationMode, action },
  });

  return { assignmentId };
}
