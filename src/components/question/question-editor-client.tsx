"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  GripVertical,
  ImagePlus,
  Loader2,
  Music,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import {
  DIFFICULTY_LABELS,
  QUESTION_TYPE_LABELS,
} from "@/constants/app";
import type {
  DifficultyLevel,
  ExamStatus,
  QuestionType,
  RichTextDoc,
} from "@/types/database";
import { toast } from "sonner";

export interface EditableOption {
  localId: string;
  label: string;
  content_json: RichTextDoc;
  content_text: string;
  match_target: string;
  is_correct: boolean;
}

export interface EditableQuestion {
  localId: string;
  question_type: QuestionType;
  prompt_json: RichTextDoc;
  prompt_text: string;
  answer_key: Record<string, unknown>;
  explanation_json: RichTextDoc | null;
  points: number;
  difficulty: DifficultyLevel;
  tags: string[];
  metadata: Record<string, unknown>;
  options: EditableOption[];
}

function makeDoc(text = ""): RichTextDoc {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  };
}

export function createEmptyQuestion(type: QuestionType = "single_choice"): EditableQuestion {
  const uid = () => crypto.randomUUID();
  const baseOptions: EditableOption[] =
    type === "single_choice" || type === "multiple_choice"
      ? [
          { localId: uid(), label: "A", content_json: makeDoc("Phương án A"), content_text: "Phương án A", match_target: "", is_correct: true },
          { localId: uid(), label: "B", content_json: makeDoc("Phương án B"), content_text: "Phương án B", match_target: "", is_correct: false },
          { localId: uid(), label: "C", content_json: makeDoc("Phương án C"), content_text: "Phương án C", match_target: "", is_correct: false },
          { localId: uid(), label: "D", content_json: makeDoc("Phương án D"), content_text: "Phương án D", match_target: "", is_correct: false },
        ]
      : type === "true_false"
        ? [
            { localId: uid(), label: "Đúng", content_json: makeDoc("Đúng"), content_text: "Đúng", match_target: "", is_correct: true },
            { localId: uid(), label: "Sai", content_json: makeDoc("Sai"), content_text: "Sai", match_target: "", is_correct: false },
          ]
        : type === "matching"
          ? [
              { localId: uid(), label: "1", content_json: makeDoc("Vế trái 1"), content_text: "Vế trái 1", match_target: "Vế phải 1", is_correct: true },
              { localId: uid(), label: "2", content_json: makeDoc("Vế trái 2"), content_text: "Vế trái 2", match_target: "Vế phải 2", is_correct: true },
            ]
          : type === "ordering"
            ? [
                { localId: uid(), label: "1", content_json: makeDoc("Bước 1"), content_text: "Bước 1", match_target: "", is_correct: true },
                { localId: uid(), label: "2", content_json: makeDoc("Bước 2"), content_text: "Bước 2", match_target: "", is_correct: true },
              ]
            : [];

  return {
    localId: uid(),
    question_type: type,
    prompt_json: makeDoc(""),
    prompt_text: "",
    answer_key:
      type === "fill_in_blank"
        ? { accepted_answers: [""], case_sensitive: false }
        : {},
    explanation_json: null,
    points: type === "essay" ? 5 : 1,
    difficulty: "medium",
    tags: [],
    metadata: {},
    options: baseOptions,
  };
}

export function SortableQuestionCard({
  question,
  index,
  examId,
  onChange,
  onDelete,
}: {
  question: EditableQuestion;
  index: number;
  examId?: string;
  onChange: (updated: EditableQuestion) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: question.localId,
  });
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleTypeChange = (nextType: QuestionType) => {
    const fresh = createEmptyQuestion(nextType);
    onChange({
      ...question,
      question_type: nextType,
      options: fresh.options,
      answer_key: fresh.answer_key,
    });
  };

  const handleMediaUpload = async (
    file: File | undefined,
    mediaType: "image" | "audio"
  ) => {
    if (!file || !examId) return;
    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mediaType", mediaType);
      const res = await fetch(`/api/teacher/exams/${examId}/media`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Tải lên thất bại");
        return;
      }
      const existing = Array.isArray(question.metadata?.media_items)
        ? (question.metadata.media_items as Array<Record<string, unknown>>)
        : [];
      onChange({
        ...question,
        metadata: {
          ...question.metadata,
          media_items: [...existing, json.media],
        },
      });
      toast.success(`Đã đính kèm ${mediaType === "image" ? "hình ảnh" : "âm thanh"} vào câu hỏi`);
    } finally {
      setUploadingMedia(false);
    }
  };

  const mediaItems = Array.isArray(question.metadata?.media_items)
    ? (question.metadata.media_items as Array<{
        media_type: string;
        file_name: string;
        storage_path: string;
      }>)
    : [];

  return (
    <div ref={setNodeRef} style={style}>
      <Card className="border-border">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 py-3.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="cursor-grab rounded-lg p-1 text-muted-foreground hover:bg-secondary active:cursor-grabbing"
              aria-label="Kéo để sắp xếp lại câu hỏi"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <Badge variant="default">Câu {index + 1}</Badge>
            <div className="w-44">
              <Select
                value={question.question_type}
                onValueChange={(v) => handleTypeChange(v as QuestionType)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <Label className="text-xs text-muted-foreground">Điểm</Label>
              <Input
                type="number"
                min={0}
                step={0.5}
                value={question.points}
                onChange={(e) =>
                  onChange({ ...question, points: Number(e.target.value) || 0 })
                }
                className="h-8 w-20 text-xs"
              />
            </div>

            <div className="w-28">
              <Select
                value={question.difficulty}
                onValueChange={(v) =>
                  onChange({ ...question, difficulty: v as DifficultyLevel })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive"
              onClick={onDelete}
              aria-label="Xóa câu hỏi"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-4">
          {Array.isArray(question.metadata?.import_warnings) &&
          (question.metadata.import_warnings as string[]).length > 0 ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-0.5">
              <p className="font-semibold">Cần kiểm tra câu hỏi vừa tách từ file:</p>
              {(question.metadata.import_warnings as string[]).map((w, wIdx) => (
                <p key={wIdx}>• {w}</p>
              ))}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Nội dung câu hỏi (Văn bản phong phú & KaTeX)
            </Label>
            <RichTextEditor
              value={question.prompt_json}
              onChange={(doc, plain) =>
                onChange({ ...question, prompt_json: doc, prompt_text: plain })
              }
            />
          </div>

          {/* Media Attachments (available when editing a saved exam) */}
          {examId ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-secondary">
              <ImagePlus className="h-3.5 w-3.5 text-primary" />
              Đính kèm ảnh
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingMedia}
                onChange={(e) => handleMediaUpload(e.target.files?.[0], "image")}
              />
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-secondary">
              <Music className="h-3.5 w-3.5 text-accent" />
              Đính kèm âm thanh
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                disabled={uploadingMedia}
                onChange={(e) => handleMediaUpload(e.target.files?.[0], "audio")}
              />
            </label>
            {uploadingMedia ? (
              <span className="text-xs text-muted-foreground">Đang tải tệp phương tiện...</span>
            ) : null}
            {mediaItems.map((m, idx) => (
              <Badge key={`${m.storage_path}-${idx}`} variant="secondary">
                {m.media_type === "image" ? "Ảnh" : m.media_type === "audio" ? "Âm thanh" : m.media_type}: {m.file_name}
              </Badge>
            ))}
          </div>
          ) : null}

          {/* Options for Single Choice, Multiple Choice, True/False */}
          {(question.question_type === "single_choice" ||
            question.question_type === "multiple_choice" ||
            question.question_type === "true_false") && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Các lựa chọn trả lời (chọn đáp án đúng
                {question.question_type === "multiple_choice" ? " — có thể chọn nhiều" : ""})
              </Label>
              <div className="space-y-2">
                {question.options.map((opt, optIdx) => (
                  <div key={opt.localId} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const updated = question.options.map((o, i) => {
                          if (question.question_type === "multiple_choice") {
                            return i === optIdx
                              ? { ...o, is_correct: !o.is_correct }
                              : o;
                          }
                          return { ...o, is_correct: i === optIdx };
                        });
                        onChange({ ...question, options: updated });
                      }}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        opt.is_correct
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-border bg-muted text-muted-foreground hover:bg-secondary"
                      }`}
                      title="Chọn / bỏ chọn đáp án đúng"
                    >
                      {opt.label || String.fromCharCode(65 + optIdx)}
                    </button>

                    <Input
                      value={opt.content_text}
                      disabled={question.question_type === "true_false"}
                      onChange={(e) => {
                        const text = e.target.value;
                        const updated = question.options.map((o, i) =>
                          i === optIdx
                            ? { ...o, content_text: text, content_json: makeDoc(text) }
                            : o
                        );
                        onChange({ ...question, options: updated });
                      }}
                      placeholder={`Phương án ${String.fromCharCode(65 + optIdx)}`}
                    />

                    {question.question_type !== "true_false" &&
                    question.options.length > 2 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        onClick={() =>
                          onChange({
                            ...question,
                            options: question.options.filter((_, i) => i !== optIdx),
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
              {question.question_type !== "true_false" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const nextLabel = String.fromCharCode(65 + question.options.length);
                    onChange({
                      ...question,
                      options: [
                        ...question.options,
                        {
                          localId: crypto.randomUUID(),
                          label: nextLabel,
                          content_json: makeDoc(""),
                          content_text: "",
                          match_target: "",
                          is_correct: false,
                        },
                      ],
                    });
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm phương án
                </Button>
              ) : null}
            </div>
          )}

          {/* Fill in the blank */}
          {question.question_type === "fill_in_blank" && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Đáp án được chấp nhận (phân cách bằng dấu phẩy nếu có nhiều biến thể hợp lệ)
              </Label>
              <Input
                value={
                  Array.isArray(question.answer_key?.accepted_answers)
                    ? (question.answer_key.accepted_answers as string[]).join(", ")
                    : ""
                }
                onChange={(e) =>
                  onChange({
                    ...question,
                    answer_key: {
                      ...question.answer_key,
                      accepted_answers: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  })
                }
                placeholder="vd: quang hợp, pha sáng"
              />
            </div>
          )}

          {/* Matching */}
          {question.question_type === "matching" && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Các cặp nối (Vế trái → Đáp án khớp bên phải)
              </Label>
              {question.options.map((opt, optIdx) => (
                <div key={opt.localId} className="grid gap-2 sm:grid-cols-2">
                  <Input
                    value={opt.content_text}
                    placeholder={`Mục bên trái #${optIdx + 1}`}
                    onChange={(e) => {
                      const text = e.target.value;
                      onChange({
                        ...question,
                        options: question.options.map((o, i) =>
                          i === optIdx
                            ? { ...o, content_text: text, content_json: makeDoc(text) }
                            : o
                        ),
                      });
                    }}
                  />
                  <Input
                    value={opt.match_target}
                    placeholder={`Đáp án khớp #${optIdx + 1}`}
                    onChange={(e) =>
                      onChange({
                        ...question,
                        options: question.options.map((o, i) =>
                          i === optIdx ? { ...o, match_target: e.target.value } : o
                        ),
                      })
                    }
                  />
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  onChange({
                    ...question,
                    options: [
                      ...question.options,
                      {
                        localId: crypto.randomUUID(),
                        label: String(question.options.length + 1),
                        content_json: makeDoc(""),
                        content_text: "",
                        match_target: "",
                        is_correct: true,
                      },
                    ],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm cặp
              </Button>
            </div>
          )}

          {/* Ordering */}
          {question.question_type === "ordering" && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Thứ tự đúng (Từ trên xuống dưới)
              </Label>
              {question.options.map((opt, optIdx) => (
                <div key={opt.localId} className="flex items-center gap-2">
                  <Badge variant="secondary">#{optIdx + 1}</Badge>
                  <Input
                    value={opt.content_text}
                    placeholder={`Bước ${optIdx + 1}`}
                    onChange={(e) => {
                      const text = e.target.value;
                      onChange({
                        ...question,
                        options: question.options.map((o, i) =>
                          i === optIdx
                            ? {
                                ...o,
                                label: String(optIdx + 1),
                                content_text: text,
                                content_json: makeDoc(text),
                              }
                            : o
                        ),
                      });
                    }}
                  />
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  onChange({
                    ...question,
                    options: [
                      ...question.options,
                      {
                        localId: crypto.randomUUID(),
                        label: String(question.options.length + 1),
                        content_json: makeDoc(""),
                        content_text: "",
                        match_target: "",
                        is_correct: true,
                      },
                    ],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm bước
              </Button>
            </div>
          )}

          {/* Short Answer / Essay / File Upload */}
          {(question.question_type === "short_answer" ||
            question.question_type === "essay" ||
            question.question_type === "file_upload") && (
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Hướng dẫn chấm / Đáp án mẫu (Chỉ giáo viên xem cho đến khi công bố)
              </Label>
              <Textarea
                value={String(question.answer_key?.sample_answer ?? "")}
                onChange={(e) =>
                  onChange({
                    ...question,
                    answer_key: {
                      ...question.answer_key,
                      sample_answer: e.target.value,
                    },
                  })
                }
                placeholder="Các ý chính hoặc tiêu chí chấm điểm cho câu tự luận..."
              />
            </div>
          )}

          {/* Explanation */}
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Giải thích sau khi nộp bài (tùy chọn)
            </Label>
            <RichTextEditor
              compact
              value={question.explanation_json ?? makeDoc("")}
              placeholder="Giải thích lý do đáp án đúng (chỉ hiển thị khi công bố đáp án)..."
              onChange={(doc) => onChange({ ...question, explanation_json: doc })}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function QuestionEditorClient({
  examId,
  initialTitle,
  initialDescription,
  initialInstructions,
  initialDuration,
  initialStatus,
  versionNumber,
  isVersionLocked,
  initialQuestions,
}: {
  examId: string;
  initialTitle: string;
  initialDescription: string;
  initialInstructions: string;
  initialDuration: number;
  initialStatus: ExamStatus;
  versionNumber: number;
  isVersionLocked: boolean;
  initialQuestions: EditableQuestion[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [duration, setDuration] = useState(initialDuration);
  const [status, setStatus] = useState<ExamStatus>(initialStatus);
  const [questions, setQuestions] = useState<EditableQuestion[]>(
    initialQuestions.length > 0 ? initialQuestions : [createEmptyQuestion("single_choice")]
  );
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setQuestions((items) => {
      const oldIndex = items.findIndex((i) => i.localId === active.id);
      const newIndex = items.findIndex((i) => i.localId === over.id);
      return arrayMove(items, oldIndex, newIndex);
    });
  };

  const totalPoints = questions.reduce((sum, q) => sum + Number(q.points || 0), 0);

  const handleSave = async (nextStatus?: ExamStatus) => {
    const emptyPromptIndex = questions.findIndex((q) => !q.prompt_text.trim());
    if (emptyPromptIndex !== -1) {
      toast.error(`Câu hỏi #${emptyPromptIndex + 1} cần có nội dung câu hỏi.`);
      return;
    }

    setSaving(true);
    try {
      const targetStatus = nextStatus ?? status;
      const res = await fetch(`/api/teacher/exams/${examId}/questions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          instructions,
          defaultDurationMinutes: duration,
          status: targetStatus,
          questions: questions.map((q) => ({
            question_type: q.question_type,
            prompt_json: q.prompt_json,
            prompt_text: q.prompt_text,
            answer_key: q.answer_key,
            explanation_json: q.explanation_json,
            points: q.points,
            difficulty: q.difficulty,
            tags: q.tags,
            metadata: q.metadata,
            options: q.options.map((opt, idx) => ({
              label: opt.label,
              content_json: opt.content_json,
              content_text: opt.content_text,
              match_target: opt.match_target || null,
              is_correct: opt.is_correct,
              order_index: idx,
            })),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu đề thi");
        return;
      }

      setStatus(targetStatus);
      toast.success(
        targetStatus === "published"
          ? "Đã lưu và xuất bản đề thi!"
          : "Đã lưu bản nháp đề thi!"
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const statusLabels: Record<string, string> = {
    draft: "Bản nháp",
    published: "Đã xuất bản",
    archived: "Đã lưu trữ",
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/teacher/exams"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách đề thi
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">Trình soạn đề thi & câu hỏi</h1>
            <Badge variant="outline">v{versionNumber}</Badge>
            <Badge variant={status === "published" ? "success" : "warning"}>
              {statusLabels[status] ?? status}
            </Badge>
            <Badge variant="secondary">Tổng {totalPoints} điểm</Badge>
          </div>
          {isVersionLocked ? (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Phiên bản này đã được giao cho học sinh và đang khóa. Khi lưu chỉnh sửa, hệ thống sẽ tự động tạo phiên bản v
              {versionNumber + 1} để bảo toàn các bài nộp trước đó.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/teacher/exams/${examId}/preview`}>
              <Eye className="h-4 w-4" />
              Xem trước
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => handleSave()}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu nháp
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => handleSave("published")}
          >
            <CheckCircle2 className="h-4 w-4" />
            Lưu & Xuất bản
          </Button>
        </div>
      </div>

      {/* Exam Metadata */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Thiết lập đề thi</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ex-title">Tên đề thi</Label>
            <Input
              id="ex-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-dur">Thời lượng mặc định (phút)</Label>
            <Input
              id="ex-dur"
              type="number"
              min={1}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 45)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-desc">Mô tả</Label>
            <Textarea
              id="ex-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Phạm vi kiến thức & các chủ đề..."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-inst">Hướng dẫn cho học sinh</Label>
            <Textarea
              id="ex-inst"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Nội quy phòng thi, quy định máy tính, lưu ý nộp bài..."
            />
          </div>
        </CardContent>
      </Card>

      {/* Drag-and-drop Questions */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={questions.map((q) => q.localId)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-4">
            {questions.map((question, idx) => (
              <SortableQuestionCard
                key={question.localId}
                question={question}
                index={idx}
                examId={examId}
                onChange={(updated) =>
                  setQuestions((prev) =>
                    prev.map((q) => (q.localId === question.localId ? updated : q))
                  )
                }
                onDelete={() =>
                  setQuestions((prev) =>
                    prev.length > 1
                      ? prev.filter((q) => q.localId !== question.localId)
                      : prev
                  )
                }
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card/60 p-4">
        <span className="text-xs font-medium text-muted-foreground mr-2">Thêm câu hỏi:</span>
        {(
          [
            "single_choice",
            "multiple_choice",
            "true_false",
            "fill_in_blank",
            "short_answer",
            "matching",
            "ordering",
            "essay",
            "file_upload",
          ] as QuestionType[]
        ).map((t) => (
          <Button
            key={t}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQuestions((prev) => [...prev, createEmptyQuestion(t)])}
          >
            <Plus className="h-3.5 w-3.5" />
            {QUESTION_TYPE_LABELS[t]}
          </Button>
        ))}
      </div>
    </div>
  );
}
