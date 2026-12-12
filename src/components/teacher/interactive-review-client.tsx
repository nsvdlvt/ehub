"use client";
import {questionScore,parseDecimalToFraction,formatFractionAsDecimal as fmt,sumFractions,distributeScores} from "@/features/grading/rational";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { DraftWorkflowSteps } from "@/components/teacher/draft-workflow-steps";
import type {
  HydratedAssignmentDraft,
  HydratedDraftQuestion,
  HydratedDraftReadingGroup,
} from "@/lib/classes/draft-types";
import type { ResultVisibilityMode, RichTextDoc } from "@/types/database";

const EMPTY_DOC: RichTextDoc = { type: "doc", content: [{ type: "paragraph", content: [] }] };

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocal(val: string): string | null {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function textDoc(text: string): RichTextDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
  };
}

interface QuestionValidation {
  missingPrompt: boolean;
  missingOptions: boolean;
  missingAnswer: boolean;
  duplicateOptions: boolean;
  invalidPoints: boolean;
}

function validateQuestion(q: HydratedDraftQuestion): QuestionValidation {
  const missingPrompt = !q.promptText.trim();
  const invalidPoints = !Number.isFinite(q.points) || q.points <= 0;

  let duplicateOptions = false;
  let missingOptions = false;
  let missingAnswer = false;

  if (q.questionType === "single_choice" || q.questionType === "multiple_choice" || q.questionType === "ordering") {
    missingOptions = q.options.length < 2;
    const normalized = q.options
      .map((o) => o.contentText.trim().toLowerCase())
      .filter(Boolean);
    duplicateOptions = new Set(normalized).size !== normalized.length;
    missingAnswer = q.options.length > 0 && !q.options.some((o) => o.isCorrect);
  } else if (q.questionType === "fill_in_blank" && q.blankReference && q.options.length === 0) {
    // Cloze blank missing options if ambiguity occurred
    missingOptions = Array.isArray(q.metadata?.warnings)
      ? (q.metadata.warnings as string[]).some((w) => w.includes("Liên kết đáp án không rõ ràng"))
      : false;
  } else if (q.questionType === "true_false") {
    missingAnswer =
      !q.options.some((o) => o.isCorrect) && typeof q.answerKey?.boolean_value !== "boolean";
  } else if (q.questionType === "fill_in_blank" || q.questionType === "short_answer") {
    const acc = q.answerKey?.accepted_answers as string[] | undefined;
    missingAnswer = !Array.isArray(acc) || acc.every((a) => !a.trim());
  }

  return { missingPrompt, missingOptions, missingAnswer, duplicateOptions, invalidPoints };
}

export function InteractiveReviewClient({
  classCode,
  className,
  initialDraft,
}: {
  classCode: string;
  className: string;
  initialDraft: HydratedAssignmentDraft;
}) {
  const router = useRouter();
  const solutionInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState(initialDraft.title);
  const [description, setDescription] = useState(initialDraft.description ?? "");
  const [readingGroups, setReadingGroups] = useState<HydratedDraftReadingGroup[]>(
    initialDraft.readingGroups
  );
  const [questions, setQuestions] = useState<HydratedDraftQuestion[]>(
    initialDraft.questions
  );
  const [solutionFile, setSolutionFile] = useState(initialDraft.solutionFile);
  const [config, setConfig] = useState(initialDraft.configJson);
  const [unmatchedSets, setUnmatchedSets] = useState<
    Array<{
      id: string;
      sourceHint: number | null;
      options: Array<{ label: string; contentJson: RichTextDoc; contentText: string; isCorrect: boolean }>;
      rawText: string;
    }>
  >(() =>
    Array.isArray(initialDraft.extractionMeta?.unmatchedOptionSets)
      ? (initialDraft.extractionMeta.unmatchedOptionSets as Array<{
          id: string;
          sourceHint: number | null;
          options: Array<{ label: string; contentJson: RichTextDoc; contentText: string; isCorrect: boolean }>;
          rawText: string;
        }>)
      : []
  );

  const [unclassifiedBlocks, setUnclassifiedBlocks] = useState<
    Array<{
      id: string;
      rawText: string;
      pageNumber: number | null;
      blockIndex: number;
      reason: string;
    }>
  >(() =>
    Array.isArray(initialDraft.extractionMeta?.unclassifiedBlocks)
      ? (initialDraft.extractionMeta.unclassifiedBlocks as Array<{
          id: string;
          rawText: string;
          pageNumber: number | null;
          blockIndex: number;
          reason: string;
        }>)
      : []
  );

  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string>>({});
  const [editingPromptId, setEditingPromptId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [uploadingSolution, setUploadingSolution] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const backHref =
    initialDraft.creationMode === "interactive_import"
      ? `/teacher/classes/${classCode}/assignments/create/import?draftId=${initialDraft.id}`
      : `/teacher/classes/${classCode}/assignments/create/manual?draftId=${initialDraft.id}`;

  const rgMap = useMemo(() => {
    const m = new Map<string, HydratedDraftReadingGroup>();
    for (const rg of readingGroups) m.set(rg.id, rg);
    return m;
  }, [readingGroups]);

  const summary = useMemo(() => {
    const totalPoints = sumFractions(questions.map(questionScore));
    let missingPromptCount = 0;
    let missingOptionsCount = 0;
    let missingAnswerCount = 0;
    let correctAnswerCount = 0;
    let explanationCount = 0;
    let reviewCount = 0;
    let duplicateOptionsCount = 0;
    let invalidPointsCount = 0;
    const typeCounts = new Map<string, number>();
    const numCounts = new Map<string, number>();

    for (const q of questions) {

      typeCounts.set(q.questionType, (typeCounts.get(q.questionType) ?? 0) + 1);
      if (typeof q.originalQuestionNumber === "number") {
        const scope = `${q.readingGroupId ?? q.metadata?.sectionId ?? 0}:${q.originalQuestionNumber}`;
        numCounts.set(scope, (numCounts.get(scope) ?? 0) + 1);
      }
      const v = validateQuestion(q);
      if (q.options.some((option) => option.isCorrect)) correctAnswerCount += 1;
      if (q.explanationText?.trim() || q.explanationJson) explanationCount += 1;
      const warnings = q.metadata?.warnings;
      if (Object.values(v).some(Boolean) || (Array.isArray(warnings) && warnings.length > 0)) {
        reviewCount += 1;
      }
      if (v.missingPrompt) missingPromptCount += 1;
      if (v.missingOptions) missingOptionsCount += 1;
      if (v.missingAnswer) missingAnswerCount += 1;
      if (v.duplicateOptions) duplicateOptionsCount += 1;
      if (v.invalidPoints) invalidPointsCount += 1;
    }

    const duplicateNumberCount = Array.from(numCounts.values()).filter((c) => c > 1).length;

    return {
      totalPoints,
      missingPromptCount,
      missingOptionsCount,
      missingAnswerCount,
      correctAnswerCount,
      explanationCount,
      reviewCount,
      duplicateOptionsCount,
      duplicateNumberCount,
      invalidPointsCount,
      invalidTotalScore: BigInt(totalPoints.numerator)<=0,
      typeBreakdown: Array.from(typeCounts.entries()),
    };
  }, [questions]);

  const currentQuestion = questions[activeIndex] ?? questions[0] ?? null;
  const activeReadingGroup = currentQuestion?.readingGroupId
    ? rgMap.get(currentQuestion.readingGroupId) ?? null
    : null;

  const updateQuestion = (
    questionId: string,
    updater: (q: HydratedDraftQuestion) => HydratedDraftQuestion
  ) => {
    setQuestions((prev) => prev.map((q) => (q.id === questionId ? updater(q) : q)));
  };

  const toggleCorrectOption = (questionId: string, optionIndex: number) => {
    updateQuestion(questionId, (question) => ({
      ...question,
      options: question.options.map((option, index) => ({
        ...option,
        isCorrect: question.questionType === "multiple_choice"
          ? index === optionIndex ? !option.isCorrect : option.isCorrect
          : index === optionIndex && !option.isCorrect,
      })),
      detectedAnswerSource: "teacher_confirmed",
    }));
  };

  const handleSolutionUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingSolution(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("parseQuestions", "false");
      const res = await fetch(`/api/teacher/classes/${classCode}/assignments/upload`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.file) {
        throw new Error(data.error || "Không thể tải lên file lời giải.");
      }
      setSolutionFile({
        id: crypto.randomUUID(),
        storageBucket: data.file.storageBucket,
        storagePath: data.file.storagePath,
        fileName: data.file.fileName,
        mimeType: data.file.mimeType,
        fileSize: data.file.fileSize,
        signedUrl: data.file.signedUrl,
        fileRole: "solution_file",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải tệp.");
    } finally {
      setUploadingSolution(false);
    }
  };

  const handleSave = async (proceedToNext = false, overrideHref?: string) => {
    if (proceedToNext) {
      if (summary.missingPromptCount > 0) {
        setError(`Còn ${summary.missingPromptCount} câu hỏi chưa có nội dung đề bài.`);
        return;
      }
      if (summary.missingAnswerCount > 0) {
        setError(
          `Còn ${summary.missingAnswerCount} câu trắc nghiệm chưa chọn đáp án đúng. Vui lòng thiết lập đáp án trước khi tiếp tục.`
        );
        return;
      }
      if (summary.invalidTotalScore || summary.invalidPointsCount > 0) {
        setError("Tổng điểm bài tập và điểm từng câu phải lớn hơn 0.");
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/drafts/${initialDraft.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim() || "Bài tập chưa đặt tên",
            description: description || null,
            solutionFile,
            configJson: config,
            extractionMeta: {
              ...(initialDraft.extractionMeta ?? {}),
              unmatchedOptionSets: unmatchedSets,
              unclassifiedBlocks,
            },
            readingGroups,
            questions: questions.map((q, idx) => ({
              id: q.id,
              originalQuestionNumber: q.originalQuestionNumber,
              blankReference: q.blankReference,
              readingGroupId: q.readingGroupId,
              questionType: q.questionType,
              orderIndex: idx,
              promptJson: q.promptJson,
              promptText: q.promptText,
              points: q.points, exactScore:q.exactScore, scoreTarget:q.scoreTarget,locked:q.locked,weight:q.weight,
              difficulty: q.difficulty,
              options: q.options,
              answerKey: q.answerKey,
              detectedAnswerSource: q.detectedAnswerSource,
              explanationJson: q.explanationJson,
              explanationMedia: q.explanationMedia,
              explanationSource: q.explanationSource,
              explanationConfidence: q.explanationConfidence,
              teacherNotes: q.teacherNotes,
              sourceFile: q.sourceFile,
              sourcePage: q.sourcePage,
              rawOcrText: q.rawOcrText,
              extractionStatus: "confirmed",
              extractionConfidence: q.extractionConfidence,
              metadata: q.metadata,
            })),
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu bản nháp.");
      if (data.draft) {
        setReadingGroups(data.draft.readingGroups ?? []);
        setQuestions(data.draft.questions ?? []);
      }

      if (overrideHref) {
        router.push(overrideHref);
      } else if (proceedToNext) {
        router.push(
          `/teacher/classes/${classCode}/assignments/create/${initialDraft.id}/extensions`
        );
      } else {
        setNotice("Đã lưu mọi thay đổi rà soát vào cơ sở dữ liệu.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 py-2">
      <DraftWorkflowSteps
        classCode={classCode}
        draftId={initialDraft.id}
        activeStep="review"
        onNavigate={async (href) => {
          await handleSave(false, href);
        }}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại bước soạn câu hỏi
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Bước 1: Đáp án &amp; Rà soát câu hỏi — Lớp {className}
          </h1>
          <p className="text-sm text-muted-foreground">
            Chỉnh sửa trực tiếp câu hỏi, xác nhận đáp án, lời giải hoặc chuyển sang Xem trước trải nghiệm học sinh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                mode === "edit"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              Chỉnh sửa đề (Giáo viên)
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                mode === "preview"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Xem trước như học sinh
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Main Layout: LEFT 65-70% (8 cols) | RIGHT 30-35% (4 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT PANEL */}
        <div className="space-y-4 lg:col-span-6 lg:min-w-0 lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto">
          {/* Question Navigator Strip */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-card p-3">
            {questions.map((q, idx) => {
              const v = validateQuestion(q);
              const hasIssue =
                v.missingPrompt ||
                v.missingOptions ||
                v.missingAnswer ||
                v.duplicateOptions ||
                v.invalidPoints;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    idx === activeIndex
                      ? "bg-primary text-primary-foreground"
                      : hasIssue && mode === "edit"
                      ? "border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                      : "border border-border bg-background hover:bg-muted"
                  }`}
                >
                  <span>Câu {idx + 1}</span>
                  {q.readingGroupId && <BookOpen className="h-3 w-3 opacity-80" />}
                </button>
              );
            })}
            {mode === "edit" && (
              <button
                type="button"
                onClick={() => {
                  const nextIdx = questions.length;
                  const nextQ: HydratedDraftQuestion = {
                    id: crypto.randomUUID(),
                    readingGroupId: currentQuestion?.readingGroupId ?? null,
                    questionType: "single_choice",
                    orderIndex: nextIdx,
                    originalQuestionNumber: null,
                    blankReference: null,
                    promptJson: textDoc(""),
                    promptText: "",
                    points: 1,
                    difficulty: "medium",
                    options: ["A", "B", "C", "D"].map((lbl, i) => ({
                      id: crypto.randomUUID(),
                      label: lbl,
                      contentJson: textDoc(""),
                      contentText: "",
                      isCorrect: i === 0,
                    })),
                    answerKey: {},
                    detectedAnswerSource: "manual",
                    explanationJson: null,
                    explanationText: "",
                    explanationMedia: [],
                    explanationSource: null,
                    explanationConfidence: null,
                    teacherNotes: null,
                    sourceFile: null,
                    sourcePage: null,
                    rawOcrText: null,
                    extractionStatus: "confirmed",
                    extractionConfidence: "high",
                    metadata: {},
                  };
                  setQuestions((prev) => [...prev, nextQ]);
                  setActiveIndex(nextIdx);
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-dashed border-primary/50 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm câu
              </button>
            )}
          </div>

          {mode === "preview" ? (
            /* STUDENT EXAM PREVIEW MODE: Hides answers & teacher explanations; pins Reading Passage on left */
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="mb-4 flex items-center justify-between border-b border-border pb-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <Eye className="h-3.5 w-3.5" />
                  Đang xem trước giao diện làm bài của học sinh (đã ẩn đáp án và lời giải)
                </span>
                <span>
                  Câu {activeIndex + 1} / {questions.length}
                </span>
              </div>

              {currentQuestion ? (
                <div
                  className={
                    activeReadingGroup
                      ? "grid gap-5 lg:grid-cols-12"
                      : "space-y-4"
                  }
                >
                  {activeReadingGroup && (
                    <aside className="max-h-[540px] overflow-y-auto rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 lg:sticky lg:top-4 lg:col-span-6 dark:border-indigo-900 dark:bg-indigo-950/20">
                      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                        {activeReadingGroup.title}
                      </p>
                      {activeReadingGroup.instructions && (
                        <p className="mb-3 text-xs italic text-muted-foreground">
                          {activeReadingGroup.instructions}
                        </p>
                      )}
                      <div className="text-sm leading-relaxed">
                        <RichTextRenderer
                          doc={activeReadingGroup.passageContent}
                          fallbackText={activeReadingGroup.passageText}
                        />
                      </div>
                    </aside>
                  )}

                  <div
                    className={
                      activeReadingGroup ? "space-y-4 lg:col-span-6" : "space-y-4"
                    }
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                      <span>Câu {activeIndex + 1}</span>
                      <span>{fmt(questionScore(currentQuestion),4)} điểm</span>
                    </div>

                    <div className="text-base leading-relaxed text-foreground">
                      <RichTextRenderer
                        doc={currentQuestion.promptJson}
                        fallbackText={currentQuestion.promptText}
                      />
                    </div>

                    {currentQuestion.options.length > 0 && (
                      <div className="space-y-2">
                        {currentQuestion.options.map((opt, idx) => {
                          const selected =
                            previewAnswers[currentQuestion.id] === opt.label;
                          return (
                            <button
                              key={opt.id || idx}
                              type="button"
                              onClick={() =>
                                setPreviewAnswers((prev) => ({
                                  ...prev,
                                  [currentQuestion.id]: opt.label,
                                }))
                              }
                              className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition-colors ${
                                selected
                                  ? "border-primary bg-primary/5"
                                  : "border-border hover:bg-muted/40"
                              }`}
                            >
                              <span className="font-bold">{opt.label}.</span>
                              <RichTextRenderer
                                doc={opt.contentJson}
                                fallbackText={opt.contentText}
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex justify-between pt-3">
                      <button
                        type="button"
                        disabled={activeIndex === 0}
                        onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                        className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                      >
                        ← Câu trước
                      </button>
                      <button
                        type="button"
                        disabled={activeIndex >= questions.length - 1}
                        onClick={() =>
                          setActiveIndex((i) => Math.min(questions.length - 1, i + 1))
                        }
                        className="rounded-xl bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-40"
                      >
                        Câu tiếp →
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            /* TEACHER EDIT & REVIEW MODE */
            <div className="space-y-4">
              {activeReadingGroup && (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4 dark:border-indigo-900 dark:bg-indigo-950/20">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      <BookOpen className="h-4 w-4" />
                      Ngữ liệu chung cho câu này: {activeReadingGroup.title}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Không bị lặp khi hiển thị cho học sinh
                    </span>
                  </div>
                  <RichTextEditor
                    key={`rg-${activeReadingGroup.id}`}
                    compact
                    value={activeReadingGroup.passageContent}
                    onChange={(doc, text) =>
                      setReadingGroups((prev) =>
                        prev.map((g) =>
                          g.id === activeReadingGroup.id
                            ? { ...g, passageContent: doc, passageText: text }
                            : g
                        )
                      )
                    }
                  />
                </div>
              )}

              {currentQuestion && (
                <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
                  {currentQuestion.rawOcrText && (
                    <details className="rounded-lg border border-border p-3 text-sm">
                      <summary className="cursor-pointer font-medium">
                        Nội dung từ tài liệu gốc{currentQuestion.sourcePage ? ` · Trang ${currentQuestion.sourcePage}` : ""}
                      </summary>
                      <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap font-sans text-xs">
                        {currentQuestion.rawOcrText}
                      </pre>
                    </details>
                  )}
                  {Array.isArray(currentQuestion.metadata?.warnings) && currentQuestion.metadata.warnings.length > 0 && (
                    <ul className="list-disc space-y-1 pl-5 text-xs text-amber-700 dark:text-amber-300">
                      {currentQuestion.metadata.warnings.filter((warning): warning is string => typeof warning === "string")
                        .map((warning, index) => <li key={index}>{warning}</li>)}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-bold">
                        Câu {activeIndex + 1}
                      </span>
                      {currentQuestion.blankReference && (
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                          Chỗ trống {currentQuestion.blankReference}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {currentQuestion.questionType}
                      </span>
                      {currentQuestion.detectedAnswerSource && (
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                          Nguồn đáp án: {currentQuestion.detectedAnswerSource}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {currentQuestion.originalQuestionNumber != null && (
                        <span className="text-xs text-muted-foreground">
                          Nhãn gốc {typeof currentQuestion.metadata?.originalLabel === "string"
                            ? currentQuestion.metadata.originalLabel
                            : currentQuestion.originalQuestionNumber}
                        </span>
                      )}
                      {readingGroups.length > 0 && (
                        <select
                          value={currentQuestion.readingGroupId ?? ""}
                          onChange={(e) =>
                            updateQuestion(currentQuestion.id, (q) => ({
                              ...q,
                              readingGroupId: e.target.value || null,
                            }))
                          }
                          className="max-w-[160px] rounded-lg border border-border bg-background px-2 py-1 text-xs"
                        >
                          <option value="">Không thuộc bài đọc</option>
                          {readingGroups.map((rg) => (
                            <option key={rg.id} value={rg.id}>
                              {rg.title}
                            </option>
                          ))}
                        </select>
                      )}
                      <label className="text-xs text-muted-foreground">Điểm:</label>
                      <input
                        type="number"
                        min={0.25}
                        step="any" key={currentQuestion.id+":"+currentQuestion.points}
                        defaultValue={fmt(questionScore(currentQuestion),4)}
                        onBlur={e=>{
                          const raw=e.target.value;
                          const old=fmt(questionScore(currentQuestion),4);
                          if(raw===old) return;
                          if(!/^\d+(\.\d+)?$/.test(raw)||Number(raw)<=0||raw.length>64){e.target.value=old;return;}
                          updateQuestion(currentQuestion.id,q=>({...q,points:Number(raw),exactScore:parseDecimalToFraction(raw)}));
                        }}
                        className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPromptId(
                            editingPromptId === currentQuestion.id
                              ? null
                              : currentQuestion.id
                          )
                        }
                        className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                      >
                        {editingPromptId === currentQuestion.id
                          ? "Xong đề bài"
                          : "Sửa đề bài Rich Text"}
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const v = validateQuestion(currentQuestion);
                    if (
                      !v.missingPrompt &&
                      !v.missingOptions &&
                      !v.missingAnswer &&
                      !v.duplicateOptions &&
                      !v.invalidPoints
                    ) {
                      return null;
                    }
                    return (
                      <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                        {v.missingPrompt && <div>• Thiếu nội dung câu hỏi.</div>}
                        {v.missingOptions && (
                          <div>• Thiếu phương án trả lời hoặc liên kết đáp án chưa rõ ràng.</div>
                        )}
                        {v.missingAnswer && (
                          <div>• Chưa chọn đáp án đúng (hãy tích chọn phương án đúng bên dưới).</div>
                        )}
                        {v.duplicateOptions && <div>• Có phương án bị trùng nội dung.</div>}
                        {v.invalidPoints && <div>• Điểm câu hỏi phải lớn hơn 0.</div>}
                      </div>
                    );
                  })()}

                  {/* Unmatched / Detached Option Sets Reassignment Tool */}
                  {unmatchedSets.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/50 p-3.5 text-xs dark:border-amber-800 dark:bg-amber-950/20">
                      <p className="font-semibold text-amber-900 dark:text-amber-200">
                        Bộ phương án rời chưa ghép tự động ({unmatchedSets.length}) — chọn
                        để gán vào câu hỏi đang xem:
                      </p>
                      <div className="space-y-2">
                        {unmatchedSets.map((uSet) => (
                          <div
                            key={uSet.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-medium text-foreground">
                                {uSet.options.map((o) => `${o.label}. ${o.contentText}`).join("   ")}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                updateQuestion(currentQuestion.id, (q) => ({
                                  ...q,
                                  questionType: "single_choice",
                                  options: uSet.options.map((o, i) => ({
                                    id: crypto.randomUUID(),
                                    label: o.label || String.fromCharCode(65 + i),
                                    contentJson: o.contentJson,
                                    contentText: o.contentText,
                                    isCorrect: o.isCorrect,
                                  })),
                                }));
                                setUnmatchedSets((prev) =>
                                  prev.filter((item) => item.id !== uSet.id)
                                );
                                setNotice(
                                  `Đã gán bộ phương án vào Câu ${
                                    activeIndex + 1
                                  }.`
                                );
                              }}
                              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                            >
                              Gán vào Câu {activeIndex + 1}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {editingPromptId === currentQuestion.id ? (
                    <RichTextEditor
                      key={`edit-prompt-${currentQuestion.id}`}
                      value={currentQuestion.promptJson}
                      onChange={(doc, text) =>
                        updateQuestion(currentQuestion.id, (q) => ({
                          ...q,
                          promptJson: doc,
                          promptText: text,
                        }))
                      }
                    />
                  ) : (
                    <div className="rounded-xl border border-border/60 bg-background p-4 text-sm leading-relaxed">
                      <RichTextRenderer
                        doc={currentQuestion.promptJson}
                        fallbackText={currentQuestion.promptText}
                      />
                    </div>
                  )}

                  {/* Options with Blue Correct Answer Badge & Inline Edit */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Phương án trả lời (tích chọn Đáp án đúng — hiển thị màu xanh dương)
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(currentQuestion.id, (q) => ({
                            ...q,
                            questionType:
                              q.options.length === 0 ? "single_choice" : q.questionType,
                            options: [
                              ...q.options,
                              {
                                id: crypto.randomUUID(),
                                label: String.fromCharCode(65 + q.options.length),
                                contentJson: textDoc(""),
                                contentText: "",
                                isCorrect: false,
                              },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Thêm phương án
                      </button>
                    </div>
                    {currentQuestion.options.map((opt, oIdx) => (
                      <div
                        key={opt.id || oIdx}
                        className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
                          opt.isCorrect
                            ? "border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-100"
                            : "border-border bg-background"
                        }`}
                      >
                        <input
                          type={
                            currentQuestion.questionType === "multiple_choice"
                              ? "checkbox"
                              : "radio"
                          }
                          name={`rev-ans-${currentQuestion.id}`}
                          checked={opt.isCorrect}
                          onChange={() => toggleCorrectOption(currentQuestion.id, oIdx)}
                          className="h-4 w-4 accent-blue-600"
                        />
                        <span className="w-6 text-xs font-bold">{opt.label}.</span>
                        <input
                          type="text"
                          value={opt.contentText}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateQuestion(currentQuestion.id, (q) => ({
                              ...q,
                              options: q.options.map((o, i) =>
                                i === oIdx
                                  ? {
                                      ...o,
                                      contentText: val,
                                      contentJson: textDoc(val),
                                    }
                                  : o
                              ),
                            }));
                          }}
                          className="flex-1 bg-transparent text-sm outline-none"
                        />
                        {opt.isCorrect && (
                          <span className="shrink-0 rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                            ✓ Đáp án đúng
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Light-yellow Detailed Explanation Editor */}
                  <div id="review-explanation" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 dark:border-amber-800 dark:bg-amber-950/20">
                    <div className="flex items-center justify-between">
                      <span className="rounded bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:bg-amber-800 dark:text-amber-100">
                        Giải thích
                      </span>
                      <span className="text-[11px] text-amber-900/70 dark:text-amber-300">
                        Không tự hiển thị cho học sinh trước khi được phép công bố
                      </span>
                    </div>
                    <RichTextEditor
                      key={`rev-exp-${currentQuestion.id}`}
                      compact
                      value={currentQuestion.explanationJson ?? EMPTY_DOC}
                      onChange={(doc, text) =>
                        updateQuestion(currentQuestion.id, (q) => ({
                          ...q,
                          explanationJson: text.trim() || doc.content?.some((node) => node.type !== "paragraph") ? doc : null,
                          explanationText: text,
                        }))
                      }
                      placeholder="Nhập hoặc chỉnh sửa lời giải chi tiết cho câu này..."
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT PANEL (30-35%, 4 cols) */}
        <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-6 lg:min-w-0 lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto">
          <div className="space-y-3 border-b border-border pb-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              Thông tin &amp; Cấu hình bài tập
            </h2>

            <div className="space-y-1">
              <label className="text-xs font-medium">Tiêu đề bài tập *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Mô tả</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-border bg-background p-2.5 text-xs"
              />
            </div>
          </div>

          {unclassifiedBlocks.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/20">
              <p className="font-semibold text-amber-950 dark:text-amber-200">
                Nội dung chưa phân loại ({unclassifiedBlocks.length})
              </p>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {unclassifiedBlocks.map((ub) => (
                  <div
                    key={ub.id}
                    className="space-y-1.5 rounded-lg border border-amber-200 bg-background p-2 dark:border-amber-900"
                  >
                    <p className="line-clamp-3 text-[11px] text-foreground">{ub.rawText}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {ub.pageNumber ? `Trang ${ub.pageNumber} • ` : ""}
                      {ub.reason}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {currentQuestion && (
                        <button
                          type="button"
                          onClick={() => {
                            const merged = `${currentQuestion.promptText}\n${ub.rawText}`.trim();
                            updateQuestion(currentQuestion.id, (q) => ({
                              ...q,
                              promptText: merged,
                              promptJson: textDoc(merged),
                            }));
                            setUnclassifiedBlocks((prev) =>
                              prev.filter((item) => item.id !== ub.id)
                            );
                          }}
                          className="rounded border border-border px-2 py-0.5 text-[10px] font-medium hover:bg-muted"
                        >
                          + Ghép vào câu đang xem
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setUnclassifiedBlocks((prev) =>
                            prev.filter((item) => item.id !== ub.id)
                          )
                        }
                        className="rounded border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-muted"
                      >
                        Bỏ qua
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Stats Breakdown */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <p className="text-muted-foreground">Số câu hỏi</p>
              <p className="mt-0.5 text-lg font-bold text-foreground">
                {questions.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <p className="text-muted-foreground">Tổng điểm</p>
              <p className="mt-0.5 text-lg font-bold text-foreground">
                {fmt(summary.totalPoints)}
                <button type="button" className="ml-2 text-xs text-primary" onClick={()=>{
                  const raw=window.prompt("Tổng điểm cần chia",fmt(summary.totalPoints));
                  if(!raw) return;
                  try {
                    const scores=distributeScores(parseDecimalToFraction(raw),questions);
                    setQuestions(questions.map((q,i)=>({...q,exactScore:scores[i],scoreTarget:raw,points:Number(fmt(scores[i],10))})));
                  } catch {window.alert("Không thể chia điểm, kiểm tra lại tổng điểm.");}
                }}>Chia điểm</button>
              </p>
            </div>
          </div>

          {unclassifiedBlocks.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/20">
              <p className="font-semibold text-amber-950 dark:text-amber-200">
                Nội dung chưa phân loại ({unclassifiedBlocks.length})
              </p>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {unclassifiedBlocks.map((ub) => (
                  <div
                    key={ub.id}
                    className="space-y-1.5 rounded-lg border border-amber-200 bg-background p-2 dark:border-amber-900"
                  >
                    <p className="line-clamp-3 text-[11px] text-foreground">{ub.rawText}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {ub.pageNumber ? `Trang ${ub.pageNumber} • ` : ""}
                      {ub.reason}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {currentQuestion && (
                        <button
                          type="button"
                          onClick={() => {
                            const merged = `${currentQuestion.promptText}\n${ub.rawText}`.trim();
                            updateQuestion(currentQuestion.id, (q) => ({
                              ...q,
                              promptText: merged,
                              promptJson: textDoc(merged),
                            }));
                            setUnclassifiedBlocks((prev) =>
                              prev.filter((item) => item.id !== ub.id)
                            );
                          }}
                          className="rounded border border-border px-2 py-0.5 text-[10px] font-medium hover:bg-muted"
                        >
                          + Ghép vào câu đang xem
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setUnclassifiedBlocks((prev) =>
                            prev.filter((item) => item.id !== ub.id)
                          )
                        }
                        className="rounded border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-muted"
                      >
                        Bỏ qua
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {summary.typeBreakdown.length > 0 && (
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-muted-foreground">Phân bổ dạng câu hỏi</p>
              <div className="flex flex-wrap gap-1.5">
                {summary.typeBreakdown.map(([type, count]) => (
                  <span
                    key={type}
                    className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px]"
                  >
                    {type}: <strong>{count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-3 text-xs">
            {[
              ["Đề bài chung", readingGroups.length],
              ["Có đáp án được chọn", summary.correctAnswerCount],
              ["Thiếu đáp án", summary.missingAnswerCount],
              ["Có giải thích", summary.explanationCount],
              ["Cần kiểm tra", summary.reviewCount],
              ["Khối chưa phân loại", unclassifiedBlocks.length],
            ].map(([label, count]) => (
              <div key={label} className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold">{count}</dd>
              </div>
            ))}
          </dl>

          {currentQuestion && (
            <div className="space-y-2 rounded-xl border border-border p-3 text-xs">
              <p className="font-semibold">Đáp án câu đang xem</p>
              <div className="flex flex-wrap gap-2">
                {currentQuestion.options.map((option, index) => (
                  <button
                    key={option.id ?? index}
                    type="button"
                    aria-pressed={option.isCorrect}
                    onClick={() => toggleCorrectOption(currentQuestion.id, index)}
                    className={`rounded-md border px-2 py-1 ${option.isCorrect
                      ? "border-blue-400 bg-blue-50 font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-100"
                      : "border-border"}`}
                  >
                    {option.isCorrect ? "✓ " : ""}{option.label}
                  </button>
                ))}
              </div>
              <a href="#review-explanation" className="text-primary hover:underline">
                {currentQuestion.explanationJson || currentQuestion.explanationText ? "Sửa giải thích" : "Thêm giải thích"}
              </a>
            </div>
          )}

          {/* Validation Checklist */}
          <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3 text-xs">
            <p className="font-semibold text-foreground">Kiểm tra hợp lệ</p>
            <div className="space-y-1 text-muted-foreground">
              <div className="flex justify-between">
                <span>Câu thiếu nội dung:</span>
                <strong
                  className={
                    summary.missingPromptCount > 0 ? "text-destructive" : "text-emerald-600"
                  }
                >
                  {summary.missingPromptCount}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Câu thiếu phương án:</span>
                <strong
                  className={
                    summary.missingOptionsCount > 0 ? "text-amber-600" : "text-emerald-600"
                  }
                >
                  {summary.missingOptionsCount}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Trùng số câu hỏi gốc:</span>
                <strong
                  className={
                    summary.duplicateNumberCount > 0 ? "text-amber-600" : "text-emerald-600"
                  }
                >
                  {summary.duplicateNumberCount}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Bộ đáp án rời chưa ghép:</span>
                <strong
                  className={unmatchedSets.length > 0 ? "text-amber-600" : "text-emerald-600"}
                >
                  {unmatchedSets.length}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Câu thiếu đáp án:</span>
                <strong
                  className={
                    summary.missingAnswerCount > 0 ? "text-amber-600" : "text-emerald-600"
                  }
                >
                  {summary.missingAnswerCount}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Phương án bị trùng:</span>
                <strong
                  className={
                    summary.duplicateOptionsCount > 0 ? "text-amber-600" : "text-emerald-600"
                  }
                >
                  {summary.duplicateOptionsCount}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Đoạn chưa phân loại:</span>
                <strong
                  className={unclassifiedBlocks.length > 0 ? "text-amber-600" : "text-emerald-600"}
                >
                  {unclassifiedBlocks.length}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Điểm câu hỏi hợp lệ:</span>
                <strong
                  className={
                    summary.invalidPointsCount > 0 ? "text-destructive" : "text-emerald-600"
                  }
                >
                  {summary.invalidPointsCount === 0 ? "Đạt" : "Lỗi"}
                </strong>
              </div>
            </div>
          </div>

          {unclassifiedBlocks.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/20">
              <p className="font-semibold text-amber-950 dark:text-amber-200">
                Nội dung chưa phân loại ({unclassifiedBlocks.length})
              </p>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {unclassifiedBlocks.map((ub) => (
                  <div
                    key={ub.id}
                    className="space-y-1.5 rounded-lg border border-amber-200 bg-background p-2 dark:border-amber-900"
                  >
                    <p className="line-clamp-3 text-[11px] text-foreground">{ub.rawText}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {ub.pageNumber ? `Trang ${ub.pageNumber} • ` : ""}
                      {ub.reason}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {currentQuestion && (
                        <button
                          type="button"
                          onClick={() => {
                            const merged = `${currentQuestion.promptText}\n${ub.rawText}`.trim();
                            updateQuestion(currentQuestion.id, (q) => ({
                              ...q,
                              promptText: merged,
                              promptJson: textDoc(merged),
                            }));
                            setUnclassifiedBlocks((prev) =>
                              prev.filter((item) => item.id !== ub.id)
                            );
                          }}
                          className="rounded border border-border px-2 py-0.5 text-[10px] font-medium hover:bg-muted"
                        >
                          + Ghép vào câu đang xem
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setUnclassifiedBlocks((prev) =>
                            prev.filter((item) => item.id !== ub.id)
                          )
                        }
                        className="rounded border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-muted"
                      >
                        Bỏ qua
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Timing & Result Visibility */}
          <div className="space-y-2.5 border-t border-border pt-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-medium">Thời gian mở</label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocal(config.startsAt)}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      startsAt: fromDatetimeLocal(e.target.value),
                    }))
                  }
                  className="w-full rounded-lg border border-border bg-background px-2 py-1.5"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Deadline</label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocal(config.dueAt)}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      dueAt: fromDatetimeLocal(e.target.value),
                    }))
                  }
                  className="w-full rounded-lg border border-border bg-background px-2 py-1.5"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
              <span className="font-medium">Giới hạn thời gian</span>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={config.isTimed}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, isTimed: e.target.checked }))
                  }
                  className="h-4 w-4 accent-primary"
                />
                {config.isTimed && (
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={config.durationMinutes}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        durationMinutes: Number(e.target.value) || 45,
                      }))
                    }
                    className="w-16 rounded border border-border px-2 py-1 text-xs"
                  />
                )}
                {config.isTimed && <span>phút</span>}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <div>
                  <p className="font-medium text-foreground">Đảo thứ tự câu trong tất cả các phần</p>
                  <p className="text-[11px] text-muted-foreground">
                    Giữ nguyên liên kết và thứ tự cụm câu trong cùng bài đọc.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(config.shuffleQuestions)}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, shuffleQuestions: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
              </label>

              <label className="flex items-start justify-between gap-2 border-t border-border pt-2 cursor-pointer">
                <div>
                  <p className="font-medium text-foreground">Đảo thứ tự đáp án trong tất cả các phần</p>
                  <p className="text-[11px] text-muted-foreground">
                    Mỗi lượt thi xáo trộn đáp án A/B/C/D nhưng vẫn chấm đúng theo ID gốc.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(config.shuffleOptions)}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, shuffleOptions: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
              </label>
            </div>

            <div className="space-y-1">
              <label className="font-medium">Hiển thị kết quả cho học sinh</label>
              <select
                value={config.resultVisibility}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    resultVisibility: e.target.value as ResultVisibilityMode,
                  }))
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
              >
                <option value="immediate_score_only">Xem điểm ngay sau nộp</option>
                <option value="immediate_with_answers">
                  Xem điểm &amp; đáp án ngay sau nộp
                </option>
                <option value="after_deadline_score_only">
                  Xem điểm sau khi hết hạn
                </option>
                <option value="after_deadline_with_answers">
                  Xem điểm &amp; đáp án sau hết hạn
                </option>
                <option value="manual_release">Giáo viên chủ động công bố</option>
              </select>
            </div>
          </div>

          {unclassifiedBlocks.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/20">
              <p className="font-semibold text-amber-950 dark:text-amber-200">
                Nội dung chưa phân loại ({unclassifiedBlocks.length})
              </p>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {unclassifiedBlocks.map((ub) => (
                  <div
                    key={ub.id}
                    className="space-y-1.5 rounded-lg border border-amber-200 bg-background p-2 dark:border-amber-900"
                  >
                    <p className="line-clamp-3 text-[11px] text-foreground">{ub.rawText}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {ub.pageNumber ? `Trang ${ub.pageNumber} • ` : ""}
                      {ub.reason}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {currentQuestion && (
                        <button
                          type="button"
                          onClick={() => {
                            const merged = `${currentQuestion.promptText}\n${ub.rawText}`.trim();
                            updateQuestion(currentQuestion.id, (q) => ({
                              ...q,
                              promptText: merged,
                              promptJson: textDoc(merged),
                            }));
                            setUnclassifiedBlocks((prev) =>
                              prev.filter((item) => item.id !== ub.id)
                            );
                          }}
                          className="rounded border border-border px-2 py-0.5 text-[10px] font-medium hover:bg-muted"
                        >
                          + Ghép vào câu đang xem
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setUnclassifiedBlocks((prev) =>
                            prev.filter((item) => item.id !== ub.id)
                          )
                        }
                        className="rounded border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-muted"
                      >
                        Bỏ qua
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Optional Detailed Solution Attachment */}
          <div className="space-y-2 border-t border-border pt-3 text-xs">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-amber-600" />
              Đính kèm file lời giải chi tiết (tùy chọn)
            </p>
            <input
              ref={solutionInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                void handleSolutionUpload(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            {solutionFile ? (
              <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50/60 px-2.5 py-2 dark:bg-amber-950/20">
                <span className="truncate font-medium">{solutionFile.fileName}</span>
                <button
                  type="button"
                  onClick={() => setSolutionFile(null)}
                  className="text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingSolution}
                onClick={() => solutionInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-2 font-medium hover:bg-muted"
              >
                {uploadingSolution ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload PDF/Word lời giải
              </button>
            )}
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Tiếp tục: Bước 2 — Mở rộng
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Lưu bản nháp
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
