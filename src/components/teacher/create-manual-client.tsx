"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  GripVertical,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { parseQuickSyntax } from "@/features/imports/syntax-parser";
import type {
  HydratedAssignmentDraft,
  HydratedDraftOption,
  HydratedDraftQuestion,
  HydratedDraftReadingGroup,
} from "@/lib/classes/draft-types";
import type { PassageType, QuestionType, RichTextDoc } from "@/types/database";

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: "single_choice", label: "Trắc nghiệm một đáp án" },
  { value: "multiple_choice", label: "Trắc nghiệm nhiều đáp án" },
  { value: "true_false", label: "Đúng / Sai" },
  { value: "fill_in_blank", label: "Điền vào chỗ trống" },
  { value: "short_answer", label: "Trả lời ngắn" },
  { value: "matching", label: "Nối đáp án" },
  { value: "ordering", label: "Sắp xếp thứ tự" },
  { value: "essay", label: "Tự luận" },
  { value: "file_upload", label: "Nộp file trả lời" },
];

const TYPE_SHORT_LABEL = Object.fromEntries(
  QUESTION_TYPE_OPTIONS.map((t) => [t.value, t.label])
) as Record<QuestionType, string>;

const EMPTY_DOC: RichTextDoc = { type: "doc", content: [{ type: "paragraph", content: [] }] };

function textDoc(text: string): RichTextDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
  };
}

function makeTempId(prefix: string): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildBlankQuestion(orderIndex: number, type: QuestionType = "single_choice"): HydratedDraftQuestion {
  const defaultOpts: HydratedDraftOption[] =
    type === "single_choice" || type === "multiple_choice"
      ? ["A", "B", "C", "D"].map((lbl, idx) => ({
          id: makeTempId(`opt-${idx}`),
          label: lbl,
          contentJson: textDoc(""),
          contentText: "",
          isCorrect: idx === 0 && type === "single_choice",
        }))
      : type === "true_false"
      ? [
          { id: makeTempId("tf-1"), label: "A", contentJson: textDoc("Đúng"), contentText: "Đúng", isCorrect: true },
          { id: makeTempId("tf-2"), label: "B", contentJson: textDoc("Sai"), contentText: "Sai", isCorrect: false },
        ]
      : type === "matching" || type === "ordering"
      ? [0, 1, 2].map((idx) => ({
          id: makeTempId(`m-${idx}`),
          label: String(idx + 1),
          contentJson: textDoc(""),
          contentText: "",
          matchTarget: type === "matching" ? "" : null,
          isCorrect: true,
        }))
      : [];

  return {
    id: makeTempId("q"),
    readingGroupId: null,
    questionType: type,
    orderIndex,
    promptJson: EMPTY_DOC,
    promptText: "",
    points: 1,
    difficulty: "medium",
    options: defaultOpts,
    answerKey: type === "true_false" ? { boolean_value: true } : {},
    detectedAnswerSource: null,
    explanationJson: null,
    explanationText: "",
    explanationMedia: [],
    explanationSource: "manual",
    explanationConfidence: "high",
    teacherNotes: null,
    sourceFile: null,
    sourcePage: null,
    rawOcrText: null,
    extractionStatus: "confirmed",
    extractionConfidence: "high",
    metadata: {},
  };
}

function isQuestionComplete(q: HydratedDraftQuestion): boolean {
  if (!q.promptText.trim()) return false;
  if (q.questionType === "single_choice" || q.questionType === "multiple_choice") {
    return (
      q.options.length >= 2 &&
      q.options.every((o) => o.contentText.trim().length > 0) &&
      q.options.some((o) => o.isCorrect)
    );
  }
  if (q.questionType === "true_false") {
    return q.options.some((o) => o.isCorrect) || typeof q.answerKey.boolean_value === "boolean";
  }
  if (q.questionType === "fill_in_blank" || q.questionType === "short_answer") {
    const acc = q.answerKey.accepted_answers as string[] | undefined;
    return Array.isArray(acc) && acc.some((a) => a.trim().length > 0);
  }
  return true;
}

function SortableQuestionItem({
  question,
  index,
  selected,
  readingGroupTitle,
  onSelect,
  onDelete,
  canDelete,
}: {
  question: HydratedDraftQuestion;
  index: number;
  selected: boolean;
  readingGroupTitle?: string | null;
  onSelect: () => void;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: question.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  const complete = isQuestionComplete(question);

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`group flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
        selected
          ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
          : "border-border bg-background hover:bg-muted/40"
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="mt-1 cursor-grab text-muted-foreground hover:text-foreground"
        title="Kéo để sắp xếp"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs font-bold text-foreground">
            Câu {index + 1}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
              {question.points}đ
            </span>
            <span
              className={`h-2 w-2 rounded-full ${
                complete ? "bg-emerald-500" : "bg-amber-500"
              }`}
              title={complete ? "Hoàn thiện" : "Chưa đủ thông tin"}
            />
          </div>
        </div>

        <p className="line-clamp-1 text-xs text-muted-foreground">
          {question.promptText.trim() || "Chưa có nội dung..."}
        </p>

        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-muted-foreground">
            {TYPE_SHORT_LABEL[question.questionType]}
          </span>
          {readingGroupTitle && (
            <span className="rounded bg-indigo-50 px-1 py-0.5 text-[10px] text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              {readingGroupTitle}
            </span>
          )}
        </div>
      </div>

      {canDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="mt-0.5 hidden rounded p-1 text-muted-foreground hover:text-destructive group-hover:block"
          title="Xóa câu"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

const SYNTAX_PLACEHOLDER = `Câu 1: Thủ đô Việt Nam là gì?
A. Hà Nội
B. Đà Nẵng
C. TP. Hồ Chí Minh
D. Huế
ANSWER: A
POINT: 1

Câu 2: 2 + 2 = ?
A. 2
B. 3
C. 4
D. 5
ANSWER: C
POINT: 1`;

export function CreateManualClient({
  classCode,
  className,
  initialDraft,
  availableExams,
}: {
  classCode: string;
  className: string;
  initialDraft: HydratedAssignmentDraft | null;
  availableExams: Array<{
    id: string;
    title: string;
    default_duration_minutes: number;
    class_id: string | null;
  }>;
}) {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const [draftId, setDraftId] = useState<string | null>(initialDraft?.id ?? null);
  const [title, setTitle] = useState(initialDraft?.title ?? "");
  const description = initialDraft?.description ?? "";
  const [readingGroups, setReadingGroups] = useState<HydratedDraftReadingGroup[]>(
    initialDraft?.readingGroups ?? []
  );
  const [questions, setQuestions] = useState<HydratedDraftQuestion[]>(() =>
    initialDraft && initialDraft.questions.length > 0
      ? initialDraft.questions
      : [buildBlankQuestion(0)]
  );
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    () =>
      (initialDraft?.questions[0]?.id ?? questions[0]?.id) || ""
  );

  // Quick syntax side modal/drawer tool
  const [showSyntaxTool, setShowSyntaxTool] = useState(false);
  const [syntaxText, setSyntaxText] = useState(SYNTAX_PLACEHOLDER);

  // Reading group drawer inside manual workspace
  const [editingGroup, setEditingGroup] = useState<HydratedDraftReadingGroup | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedQuestion =
    questions.find((q) => q.id === selectedQuestionId) ?? questions[0] ?? null;

  const syntaxPreview = useMemo(() => parseQuickSyntax(syntaxText), [syntaxText]);

  const rgMap = useMemo(() => {
    const m = new Map<string, HydratedDraftReadingGroup>();
    for (const rg of readingGroups) m.set(rg.id, rg);
    return m;
  }, [readingGroups]);

  const updateSelected = (updater: (q: HydratedDraftQuestion) => HydratedDraftQuestion) => {
    if (!selectedQuestion) return;
    setQuestions((prev) =>
      prev.map((q) => (q.id === selectedQuestion.id ? updater(q) : q))
    );
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setQuestions((prev) => {
      const oldIdx = prev.findIndex((q) => q.id === active.id);
      const newIdx = prev.findIndex((q) => q.id === over.id);
      if (oldIdx === -1 || newIdx === -1) return prev;
      return arrayMove(prev, oldIdx, newIdx).map((q, idx) => ({
        ...q,
        orderIndex: idx,
      }));
    });
  };

  const handleAddQuestion = () => {
    const next = buildBlankQuestion(questions.length);
    setQuestions((prev) => [...prev, next]);
    setSelectedQuestionId(next.id);
  };

  const handleDeleteQuestion = (id: string) => {
    if (questions.length <= 1) return;
    const nextList = questions
      .filter((q) => q.id !== id)
      .map((q, idx) => ({ ...q, orderIndex: idx }));
    setQuestions(nextList);
    if (selectedQuestionId === id) {
      setSelectedQuestionId(nextList[0]?.id ?? "");
    }
  };

  const handleTypeChange = (nextType: QuestionType) => {
    updateSelected((q) => {
      const template = buildBlankQuestion(q.orderIndex, nextType);
      const keepOpts =
        (q.questionType === "single_choice" || q.questionType === "multiple_choice") &&
        (nextType === "single_choice" || nextType === "multiple_choice");
      return {
        ...q,
        questionType: nextType,
        options: keepOpts ? q.options : template.options,
        answerKey: template.answerKey,
      };
    });
  };

  const handleApplySyntax = () => {
    if (syntaxPreview.errors.length > 0 || syntaxPreview.questions.length === 0) {
      setError("Vui lòng sửa các lỗi cú pháp trước khi chèn vào bộ câu hỏi.");
      return;
    }
    const converted: HydratedDraftQuestion[] = syntaxPreview.questions.map((sq, idx) => ({
      id: makeTempId(`syn-${idx}`),
      readingGroupId: null,
      questionType: sq.question_type,
      orderIndex: questions.length + idx,
      promptJson: sq.prompt_json,
      promptText: sq.prompt_text,
      points: sq.points,
      difficulty: sq.difficulty,
      options: sq.options.map((o, oIdx) => ({
        id: makeTempId(`opt-${oIdx}`),
        label: o.label,
        contentJson: o.content_json,
        contentText: o.content_text,
        isCorrect: o.is_correct,
      })),
      answerKey: sq.answer_key ?? {},
      detectedAnswerSource: "quick_syntax",
      explanationJson: sq.explanation_json ?? null,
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
    }));

    // Replace single blank starter question if teacher hasn't edited it
    const isStarterBlank =
      questions.length === 1 && !questions[0].promptText.trim();
    const merged = isStarterBlank
      ? converted.map((c, idx) => ({ ...c, orderIndex: idx }))
      : [...questions, ...converted];

    setQuestions(merged);
    setSelectedQuestionId(converted[0]?.id ?? merged[0]?.id ?? "");
    setShowSyntaxTool(false);
    setError(null);
    setNotice(`Đã thêm ${converted.length} câu hỏi từ trình nhập nhanh.`);
  };

  const handleLoadFromExam = async (examId: string) => {
    if (!examId) return;
    router.push(`/teacher/classes/${classCode}/assignments/create/manual?examId=${examId}`);
  };

  const saveWorkspace = async (goToReview = false) => {
    setSaving(true);
    setError(null);
    try {
      let currentId = draftId;
      if (!currentId) {
        const createRes = await fetch(`/api/teacher/classes/${classCode}/drafts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            creationMode: "interactive_manual",
            title: title.trim() || `Bài tập ${className}`,
            description: description || null,
          }),
        });
        const createdData = await createRes.json();
        if (!createRes.ok) {
          throw new Error(createdData.error || "Không thể tạo bản nháp bài tập.");
        }
        currentId = createdData.draftId;
        setDraftId(currentId);
      }

      const patchRes = await fetch(
        `/api/teacher/classes/${classCode}/drafts/${currentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim() || `Bài tập ${className}`,
            description: description || null,
            readingGroups,
            questions: questions.map((q, idx) => ({
              id: q.id,
              readingGroupId: q.readingGroupId,
              questionType: q.questionType,
              orderIndex: idx,
              promptJson: q.promptJson,
              promptText: q.promptText,
              points: q.points,
              difficulty: q.difficulty,
              options: q.options,
              answerKey: q.answerKey,
              detectedAnswerSource: q.detectedAnswerSource ?? "manual",
              explanationJson: q.explanationJson,
              explanationMedia: q.explanationMedia,
              explanationSource: "manual",
              teacherNotes: q.teacherNotes,
              extractionStatus: "confirmed",
              extractionConfidence: "high",
            })),
          }),
        }
      );
      const patchData = await patchRes.json();
      if (!patchRes.ok) {
        throw new Error(patchData.error || "Không thể lưu câu hỏi.");
      }

      // Re-sync local IDs cleanly from server response
      const serverQuestions = patchData.draft?.questions as HydratedDraftQuestion[] | undefined;
      if (serverQuestions && serverQuestions.length > 0) {
        const currentSelectedIndex = Math.max(
          0,
          questions.findIndex((q) => q.id === selectedQuestion?.id)
        );
        setReadingGroups(patchData.draft.readingGroups ?? []);
        setQuestions(serverQuestions);
        setSelectedQuestionId(
          serverQuestions[currentSelectedIndex]?.id ?? serverQuestions[0].id
        );
      }

      if (goToReview) {
        router.push(
          `/teacher/classes/${classCode}/assignments/create/${currentId}/review`
        );
      } else {
        router.replace(
          `/teacher/classes/${classCode}/assignments/create/manual?draftId=${currentId}`,
          { scroll: false }
        );
        setNotice("Đã lưu bản nháp câu hỏi thành công.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu bài tập.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Authoring Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/teacher/classes/${classCode}/assignments/create`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Chọn chế độ khác
          </Link>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Nhập tên bài tập cho lớp ${className}...`}
            className="w-64 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-semibold outline-none focus:border-emerald-500 sm:w-80"
          />
          {availableExams.length > 0 && !draftId && (
            <select
              defaultValue=""
              onChange={(e) => void handleLoadFromExam(e.target.value)}
              className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
            >
              <option value="">+ Nạp từ Ngân hàng đề...</option>
              {availableExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSyntaxTool((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              showSyntaxTool
                ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-border hover:bg-muted"
            }`}
          >
            <Code2 className="h-4 w-4" />
            Nhập nhanh bằng cú pháp
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void saveWorkspace(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Lưu nháp
          </button>

          <button
            type="button"
            disabled={saving || questions.length === 0}
            onClick={() => void saveWorkspace(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            Rà soát &amp; Cấu hình bài
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Optional Quick Syntax Panel */}
      {showSyntaxTool && (
        <div className="rounded-2xl border-2 border-emerald-500/40 bg-card p-5 shadow-md">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Công cụ nhập câu hỏi nhanh theo cú pháp
              </h2>
              <p className="text-xs text-muted-foreground">
                Phân tích cú pháp thành khối câu hỏi và thêm vào danh sách soạn thảo trực quan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSyntaxTool(false)}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <textarea
                rows={11}
                value={syntaxText}
                onChange={(e) => setSyntaxText(e.target.value)}
                className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs leading-relaxed outline-none focus:border-emerald-500"
              />
              {syntaxPreview.errors.length > 0 && (
                <div className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                  {syntaxPreview.errors.map((e, i) => (
                    <div key={i}>• {e}</div>
                  ))}
                </div>
              )}
              {syntaxPreview.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                  {syntaxPreview.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between space-y-3 rounded-xl border border-border bg-muted/20 p-3">
              <div className="max-h-64 space-y-2 overflow-y-auto">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Xem trước ({syntaxPreview.questions.length} câu hỏi nhận diện)
                </p>
                {syntaxPreview.questions.map((sq, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-border bg-background p-2.5 text-xs"
                  >
                    <p className="font-semibold">
                      Câu {idx + 1} ({sq.points}đ): {sq.prompt_text}
                    </p>
                    <div className="mt-1 space-y-0.5 pl-2">
                      {sq.options.map((o) => (
                        <div
                          key={o.label}
                          className={
                            o.is_correct ? "font-semibold text-blue-600" : "text-muted-foreground"
                          }
                        >
                          {o.label}. {o.content_text} {o.is_correct ? "✓" : ""}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleApplySyntax}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  <Plus className="h-4 w-4" />
                  Chèn {syntaxPreview.questions.length} câu vào không gian soạn thảo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Reading Group Modal/Editor */}
      {editingGroup && (
        <div className="rounded-2xl border border-indigo-300 bg-card p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              Ngữ liệu / Bài đọc dùng chung
            </h3>
            <button
              type="button"
              onClick={() => setEditingGroup(null)}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={editingGroup.title}
              onChange={(e) =>
                setEditingGroup({ ...editingGroup, title: e.target.value })
              }
              placeholder="Tên bài đọc (VD: Reading Passage 1)"
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <select
              value={editingGroup.passageType}
              onChange={(e) =>
                setEditingGroup({
                  ...editingGroup,
                  passageType: e.target.value as PassageType,
                })
              }
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
            >
              <option value="comprehension">Reading Comprehension</option>
              <option value="cloze">Cloze Test (Điền từ đoạn văn)</option>
              <option value="multi_text">Multiple Texts</option>
              <option value="advertisement">Advertisement / Notice / Email</option>
              <option value="matching_headings">Matching Headings</option>
            </select>
          </div>
          <div className="mt-3">
            <RichTextEditor
              value={editingGroup.passageContent}
              onChange={(doc, text) =>
                setEditingGroup({
                  ...editingGroup,
                  passageContent: doc,
                  passageText: text,
                })
              }
              placeholder="Nhập hoặc dán đoạn văn bài đọc vào đây..."
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setReadingGroups((prev) => {
                  const exists = prev.some((g) => g.id === editingGroup.id);
                  return exists
                    ? prev.map((g) => (g.id === editingGroup.id ? editingGroup : g))
                    : [...prev, editingGroup];
                });
                setEditingGroup(null);
              }}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Lưu nhóm bài đọc
            </button>
          </div>
        </div>
      )}

      {/* 3-Column Professional Question Authoring Workspace */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* LEFT SIDEBAR: Question Navigator (3 cols) */}
        <aside className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Danh sách câu hỏi ({questions.length})
            </h2>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm câu
            </button>
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={questions.map((q) => q.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
                {questions.map((q, idx) => (
                  <SortableQuestionItem
                    key={q.id}
                    question={q}
                    index={idx}
                    selected={selectedQuestion?.id === q.id}
                    readingGroupTitle={
                      q.readingGroupId ? rgMap.get(q.readingGroupId)?.title : null
                    }
                    onSelect={() => setSelectedQuestionId(q.id)}
                    onDelete={() => handleDeleteQuestion(q.id)}
                    canDelete={questions.length > 1}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() =>
                setEditingGroup({
                  id: makeTempId("rg"),
                  title: `Bài đọc ${readingGroups.length + 1}`,
                  instructions: "Read the following passage and answer the questions.",
                  passageType: "comprehension",
                  passageContent: EMPTY_DOC,
                  passageText: "",
                  passageMedia: [],
                  orderIndex: readingGroups.length,
                  sourcePage: null,
                })
              }
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-indigo-300 py-2 text-xs font-medium text-indigo-600 hover:bg-indigo-50/40 dark:border-indigo-800 dark:text-indigo-300"
            >
              <BookOpen className="h-3.5 w-3.5" />
              + Tạo đoạn văn / Bài đọc chung
            </button>
          </div>
        </aside>

        {/* CENTER WORKSPACE: Main Tiptap Rich Text Question Editor (5 cols) */}
        <main className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-5">
          {selectedQuestion ? (
            <>
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h2 className="text-sm font-bold text-foreground">
                  Nội dung Câu{" "}
                  {questions.findIndex((q) => q.id === selectedQuestion.id) + 1}
                </h2>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {TYPE_SHORT_LABEL[selectedQuestion.questionType]}
                </span>
              </div>

              {selectedQuestion.readingGroupId &&
                rgMap.get(selectedQuestion.readingGroupId) && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs dark:border-indigo-900 dark:bg-indigo-950/20">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-semibold text-indigo-800 dark:text-indigo-200">
                        Đang liên kết với:{" "}
                        {rgMap.get(selectedQuestion.readingGroupId)?.title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingGroup(rgMap.get(selectedQuestion.readingGroupId!) ?? null)
                        }
                        className="text-indigo-600 underline"
                      >
                        Sửa bài đọc
                      </button>
                    </div>
                    <div className="line-clamp-3 text-muted-foreground">
                      <RichTextRenderer
                        doc={rgMap.get(selectedQuestion.readingGroupId)?.passageContent}
                        fallbackText={
                          rgMap.get(selectedQuestion.readingGroupId)?.passageText
                        }
                      />
                    </div>
                  </div>
                )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Đề bài (hỗ trợ KaTeX, ảnh, bảng, copy từ Word)
                </label>
                <RichTextEditor
                  key={`prompt-${selectedQuestion.id}`}
                  value={selectedQuestion.promptJson}
                  onChange={(doc, text) =>
                    updateSelected((q) => ({
                      ...q,
                      promptJson: doc,
                      promptText: text,
                    }))
                  }
                />
              </div>

              {/* Dynamic Answer Options Area by Question Type */}
              {(selectedQuestion.questionType === "single_choice" ||
                selectedQuestion.questionType === "multiple_choice" ||
                selectedQuestion.questionType === "true_false") && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Các phương án trả lời
                    </label>
                    {selectedQuestion.questionType !== "true_false" && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSelected((q) => {
                            const nextLabel = String.fromCharCode(65 + q.options.length);
                            return {
                              ...q,
                              options: [
                                ...q.options,
                                {
                                  id: makeTempId("opt"),
                                  label: nextLabel,
                                  contentJson: textDoc(""),
                                  contentText: "",
                                  isCorrect: false,
                                },
                              ],
                            };
                          })
                        }
                        className="text-xs font-medium text-emerald-600 hover:underline"
                      >
                        + Thêm phương án
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {selectedQuestion.options.map((opt, oIdx) => (
                      <div
                        key={opt.id || oIdx}
                        className={`flex items-center gap-2 rounded-xl border p-2.5 ${
                          opt.isCorrect
                            ? "border-blue-400 bg-blue-50/70 dark:border-blue-700 dark:bg-blue-950/30"
                            : "border-border bg-background"
                        }`}
                      >
                        <input
                          type={
                            selectedQuestion.questionType === "multiple_choice"
                              ? "checkbox"
                              : "radio"
                          }
                          name={`correct-${selectedQuestion.id}`}
                          checked={opt.isCorrect}
                          onChange={() =>
                            updateSelected((q) => ({
                              ...q,
                              options: q.options.map((o, i) => {
                                if (q.questionType === "multiple_choice") {
                                  return i === oIdx ? { ...o, isCorrect: !o.isCorrect } : o;
                                }
                                return { ...o, isCorrect: i === oIdx };
                              }),
                              answerKey:
                                q.questionType === "true_false"
                                  ? { boolean_value: opt.label === "A" }
                                  : q.answerKey,
                            }))
                          }
                          className="h-4 w-4 accent-blue-600"
                        />
                        <span className="w-6 text-xs font-bold">{opt.label}.</span>
                        <input
                          type="text"
                          value={opt.contentText}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateSelected((q) => ({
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
                          placeholder={`Nhập phương án ${opt.label}...`}
                          className="flex-1 bg-transparent text-sm outline-none"
                        />
                        {opt.isCorrect && (
                          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Đáp án đúng
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(selectedQuestion.questionType === "fill_in_blank" ||
                selectedQuestion.questionType === "short_answer") && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Các đáp án được chấp nhận (cách nhau bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={
                      Array.isArray(selectedQuestion.answerKey?.accepted_answers)
                        ? (selectedQuestion.answerKey.accepted_answers as string[]).join(", ")
                        : ""
                    }
                    onChange={(e) => {
                      const vals = e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      updateSelected((q) => ({
                        ...q,
                        answerKey: { accepted_answers: vals },
                      }));
                    }}
                    placeholder="Ví dụ: Hà Nội, Ha Noi"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                  />
                </div>
              )}

              {(selectedQuestion.questionType === "matching" ||
                selectedQuestion.questionType === "ordering") && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {selectedQuestion.questionType === "matching"
                        ? "Các cặp nối đúng"
                        : "Thứ tự đúng từ trên xuống"}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected((q) => ({
                          ...q,
                          options: [
                            ...q.options,
                            {
                              id: makeTempId("mo"),
                              label: String(q.options.length + 1),
                              contentJson: textDoc(""),
                              contentText: "",
                              matchTarget:
                                q.questionType === "matching" ? "" : null,
                              isCorrect: true,
                            },
                          ],
                        }))
                      }
                      className="text-xs font-medium text-emerald-600 hover:underline"
                    >
                      + Thêm mục
                    </button>
                  </div>
                  {selectedQuestion.options.map((opt, oIdx) => (
                    <div key={opt.id || oIdx} className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={opt.contentText}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateSelected((q) => ({
                            ...q,
                            options: q.options.map((o, i) =>
                              i === oIdx
                                ? { ...o, contentText: val, contentJson: textDoc(val) }
                                : o
                            ),
                          }));
                        }}
                        placeholder={`Vế A #${oIdx + 1}`}
                        className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
                      />
                      {selectedQuestion.questionType === "matching" && (
                        <input
                          type="text"
                          value={opt.matchTarget ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateSelected((q) => ({
                              ...q,
                              options: q.options.map((o, i) =>
                                i === oIdx ? { ...o, matchTarget: val } : o
                              ),
                            }));
                          }}
                          placeholder={`Ghép với vế B #${oIdx + 1}`}
                          className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {(selectedQuestion.questionType === "essay" ||
                selectedQuestion.questionType === "file_upload") && (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                  {selectedQuestion.questionType === "essay"
                    ? "Học sinh sẽ nhập bài làm tự luận trực tiếp. Giáo viên có thể nhập hướng dẫn chấm hoặc lời giải mẫu ở cột Cài đặt bên phải."
                    : "Học sinh sẽ tải lên file bài làm cho câu hỏi này."}
                </div>
              )}
            </>
          ) : null}
        </main>

        {/* RIGHT PANEL: Question Settings & Explanation (4 cols) */}
        <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-4">
          {selectedQuestion && (
            <>
              <h2 className="border-b border-border pb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Cài đặt câu hỏi
              </h2>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Loại câu hỏi</label>
                <select
                  value={selectedQuestion.questionType}
                  onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                >
                  {QUESTION_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Điểm số</label>
                  <input
                    type="number"
                    min={0.25}
                    step={0.25}
                    value={selectedQuestion.points}
                    onChange={(e) =>
                      updateSelected((q) => ({
                        ...q,
                        points: Number(e.target.value) || 1,
                      }))
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Nhóm bài đọc</label>
                  <select
                    value={selectedQuestion.readingGroupId ?? ""}
                    onChange={(e) =>
                      updateSelected((q) => ({
                        ...q,
                        readingGroupId: e.target.value || null,
                      }))
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Độc lập</option>
                    {readingGroups.map((rg) => (
                      <option key={rg.id} value={rg.id}>
                        {rg.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Lời giải chi tiết (hiển thị nền vàng cho giáo viên)
                </label>
                <RichTextEditor
                  key={`exp-${selectedQuestion.id}`}
                  compact
                  value={selectedQuestion.explanationJson ?? EMPTY_DOC}
                  onChange={(doc, text) =>
                    updateSelected((q) => ({
                      ...q,
                      explanationJson: text.trim() ? doc : null,
                      explanationText: text,
                    }))
                  }
                  placeholder="Nhập hướng dẫn giải hoặc giải thích đáp án..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Ghi chú nội bộ của giáo viên
                </label>
                <textarea
                  rows={2}
                  value={selectedQuestion.teacherNotes ?? ""}
                  onChange={(e) =>
                    updateSelected((q) => ({
                      ...q,
                      teacherNotes: e.target.value,
                    }))
                  }
                  placeholder="Không hiển thị cho học sinh..."
                  className="w-full rounded-xl border border-border bg-background p-2.5 text-xs"
                />
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
