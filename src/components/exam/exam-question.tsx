"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, FileUp, Flag, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { QUESTION_TYPE_LABELS } from "@/constants/app";
import type { SanitizedStudentQuestion, StudentAnswerPayload } from "@/types/database";
import { cn } from "@/lib/utils/cn";
import { toast } from "sonner";

interface ExamQuestionProps {
  attemptId: string;
  question: SanitizedStudentQuestion;
  questionNumber: number;
  answer: StudentAnswerPayload;
  isFlagged: boolean;
  disabled?: boolean;
  onAnswerChange: (nextAnswer: StudentAnswerPayload) => void;
  onToggleFlag: () => void;
}

export function ExamQuestion({
  attemptId,
  question,
  questionNumber,
  answer,
  isFlagged,
  disabled = false,
  onAnswerChange,
  onToggleFlag,
}: ExamQuestionProps) {
  const [uploading, setUploading] = useState(false);

  const matchingTargets = useMemo(() => {
    if (question.question_type !== "matching") return [];
    const list = question.options
      .map((o) => o.match_target)
      .filter((t): t is string => Boolean(t));
    // Deterministic sort alphabetically so students don't see original order as a hint
    return [...new Set(list)].sort();
  }, [question]);

  const orderedIds = useMemo(() => {
    if (question.question_type !== "ordering") return [];
    if (answer.ordered_option_ids && answer.ordered_option_ids.length > 0) {
      return answer.ordered_option_ids;
    }
    return question.options.map((o) => o.id);
  }, [answer.ordered_option_ids, question]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/student/attempts/${attemptId}/upload`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Tải tệp lên thất bại");
        return;
      }
      onAnswerChange({
        ...answer,
        file_path: json.file_path,
        file_name: json.file_name,
      });
      toast.success("Đã tải tệp lên và đính kèm vào câu trả lời");
    } finally {
      setUploading(false);
    }
  };

  const origNum =
    typeof question.metadata?.originalQuestionNumber === "number"
      ? question.metadata.originalQuestionNumber
      : null;
  const blankRef =
    typeof question.metadata?.blankReference === "string"
      ? question.metadata.blankReference
      : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <Badge variant="default">Câu {origNum ?? questionNumber}</Badge>
          {blankRef ? (
            <Badge variant="outline">Chỗ trống {blankRef}</Badge>
          ) : null}
          <Badge variant="secondary">
            {QUESTION_TYPE_LABELS[question.question_type]}
          </Badge>
          <span className="text-xs font-medium text-muted-foreground">
            {question.points} điểm
          </span>
        </div>

        <Button
          type="button"
          variant={isFlagged ? "secondary" : "ghost"}
          size="sm"
          onClick={onToggleFlag}
          disabled={disabled}
          className={cn(isFlagged && "text-amber-600 dark:text-amber-400")}
        >
          <Flag className={cn("h-4 w-4", isFlagged && "fill-amber-500 text-amber-500")} />
          {isFlagged ? "Đã đánh dấu xem lại" : "Đánh dấu xem lại"}
        </Button>
      </div>

      {/* Prompt */}
      <div className="text-base leading-relaxed">
        <RichTextRenderer
          doc={question.prompt_json}
          fallbackText={question.prompt_text}
        />
      </div>

      {/* Media Attachments (signed URLs staged in metadata if present) */}
      {question.media && question.media.length > 0 ? (
        <div className="space-y-3">
          {question.media.map((m) => {
            const signedUrl = (m as unknown as { signed_url?: string }).signed_url;
            if (!signedUrl) return null;
            if (m.media_type === "image") {
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={m.id}
                  src={signedUrl}
                  alt={m.caption || m.file_name}
                  className="max-h-96 rounded-xl border border-border object-contain"
                />
              );
            }
            if (m.media_type === "audio") {
              return (
                <div key={m.id} className="rounded-xl border border-border p-3">
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                    {m.file_name}
                  </p>
                  <audio controls src={signedUrl} className="w-full" />
                </div>
              );
            }
            return null;
          })}
        </div>
      ) : null}

      {/* Answer Input Area */}
      {(question.question_type === "single_choice" ||
        question.question_type === "true_false") && (
        <div className="space-y-3">
          {question.options.map((opt) => {
            const selected = answer.selected_option_id === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() =>
                  onAnswerChange({ ...answer, selected_option_id: opt.id })
                }
                className={cn(
                  "flex w-full items-center gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer min-h-[54px]",
                  selected
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border bg-card hover:bg-secondary/70"
                )}
              >
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-muted text-muted-foreground"
                  )}
                >
                  {opt.label || "•"}
                </span>
                <div className="flex-1 text-sm sm:text-base">
                  <RichTextRenderer
                    doc={opt.content_json}
                    fallbackText={opt.content_text}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {question.question_type === "multiple_choice" && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Chọn tất cả các đáp án đúng.</p>
          {question.options.map((opt) => {
            const selectedIds = answer.selected_option_ids ?? [];
            const selected = selectedIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  const next = selected
                    ? selectedIds.filter((id) => id !== opt.id)
                    : [...selectedIds, opt.id];
                  onAnswerChange({ ...answer, selected_option_ids: next });
                }}
                className={cn(
                  "flex w-full items-center gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer min-h-[54px]",
                  selected
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border bg-card hover:bg-secondary/70"
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card"
                  )}
                >
                  {selected ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
                <span className="font-mono text-xs font-bold text-muted-foreground">
                  {opt.label}.
                </span>
                <div className="flex-1 text-sm sm:text-base">
                  <RichTextRenderer
                    doc={opt.content_json}
                    fallbackText={opt.content_text}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {question.question_type === "fill_in_blank" && (
        <div className="space-y-2">
          <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Câu trả lời của bạn
          </label>
          <Input
            value={answer.text_value ?? ""}
            disabled={disabled}
            onChange={(e) => onAnswerChange({ ...answer, text_value: e.target.value })}
            placeholder="Nhập chính xác câu trả lời của bạn tại đây..."
            className="h-12 text-base"
          />
        </div>
      )}

      {(question.question_type === "short_answer" ||
        question.question_type === "essay") && (
        <div className="space-y-2">
          <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {question.question_type === "essay" ? "Bài tự luận" : "Câu trả lời ngắn"}
          </label>
          <Textarea
            value={answer.text_value ?? ""}
            disabled={disabled}
            onChange={(e) => onAnswerChange({ ...answer, text_value: e.target.value })}
            placeholder="Viết câu trả lời của bạn rõ ràng..."
            className={cn(
              "text-base leading-relaxed",
              question.question_type === "essay" ? "min-h-[220px]" : "min-h-[120px]"
            )}
          />
        </div>
      )}

      {question.question_type === "matching" && (
        <div className="space-y-3">
          {question.options.map((opt) => {
            const pairs = answer.matching_pairs ?? {};
            return (
              <div
                key={opt.id}
                className="grid gap-3 rounded-xl border border-border p-3.5 sm:grid-cols-2 sm:items-center"
              >
                <div className="text-sm font-medium">{opt.content_text}</div>
                <select
                  disabled={disabled}
                  value={pairs[opt.id] ?? ""}
                  onChange={(e) =>
                    onAnswerChange({
                      ...answer,
                      matching_pairs: { ...pairs, [opt.id]: e.target.value },
                    })
                  }
                  className="h-10 rounded-xl border border-input bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Chọn mục tương ứng...</option>
                  {matchingTargets.map((target) => (
                    <option key={target} value={target}>
                      {target}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      )}

      {question.question_type === "ordering" && (
        <div className="space-y-2.5">
          <p className="text-xs text-muted-foreground">
            Dùng các nút mũi tên để sắp xếp các bước theo đúng thứ tự từ trên xuống dưới.
          </p>
          {orderedIds.map((optId, idx) => {
            const opt = question.options.find((o) => o.id === optId);
            if (!opt) return null;
            const swap = (targetIdx: number) => {
              const next = [...orderedIds];
              [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
              onAnswerChange({ ...answer, ordered_option_ids: next });
            };
            return (
              <div
                key={opt.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
              >
                <div className="flex items-center gap-3">
                  <Badge variant="secondary">#{idx + 1}</Badge>
                  <span className="text-sm">{opt.content_text}</span>
                </div>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={disabled || idx === 0}
                    onClick={() => swap(idx - 1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={disabled || idx === orderedIds.length - 1}
                    onClick={() => swap(idx + 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {question.question_type === "file_upload" && (
        <div className="space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border p-6 text-center hover:border-primary/50 hover:bg-muted/40">
            {uploading ? (
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            ) : (
              <FileUp className="h-6 w-6 text-primary" />
            )}
            <span className="mt-2 text-sm font-medium">
              {uploading ? "Đang tải lên..." : "Nhấn để tải tệp bài làm lên"}
            </span>
            <span className="mt-1 text-xs text-muted-foreground">
              PDF, DOCX, PNG hoặc JPG
            </span>
            <input
              type="file"
              accept=".pdf,.docx,.png,.jpg,.jpeg"
              className="hidden"
              disabled={disabled || uploading}
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
          </label>
          {answer.file_name ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300">
              Tệp đã đính kèm: <strong>{answer.file_name}</strong>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
