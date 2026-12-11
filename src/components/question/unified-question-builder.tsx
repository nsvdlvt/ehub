"use client";

import { useMemo, useState } from "react";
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
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Eye,
  LayoutList,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  createEmptyQuestion,
  SortableQuestionCard,
  type EditableQuestion,
} from "@/components/question/question-editor-client";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { parseQuickSyntax } from "@/features/imports/syntax-parser";
import { QUESTION_TYPE_LABELS } from "@/constants/app";
import type { QuestionType } from "@/types/database";

const SAMPLE_SYNTAX = `Câu 1: Thủ đô Việt Nam là gì?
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

function serializeToQuickSyntax(questions: EditableQuestion[]): string {
  return questions
    .map((q, idx) => {
      const lines: string[] = [`Câu ${idx + 1}: ${q.prompt_text || ""}`];
      const correctLabels: string[] = [];
      for (const opt of q.options) {
        lines.push(`${opt.label}. ${opt.content_text}`);
        if (opt.is_correct) correctLabels.push(opt.label);
      }
      if (correctLabels.length > 0) {
        lines.push(`ANSWER: ${correctLabels.join(", ")}`);
      }
      lines.push(`POINT: ${q.points}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

export function UnifiedQuestionBuilder({
  questions,
  onChange,
  examId,
}: {
  questions: EditableQuestion[];
  onChange: (next: EditableQuestion[]) => void;
  examId?: string;
}) {
  const [editorTab, setEditorTab] = useState<"visual" | "syntax" | "preview">("visual");
  const [syntaxText, setSyntaxText] = useState(() =>
    questions.length > 0 ? serializeToQuickSyntax(questions) : SAMPLE_SYNTAX
  );

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const parsedSyntax = useMemo(() => parseQuickSyntax(syntaxText), [syntaxText]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = questions.findIndex((q) => q.localId === active.id);
    const newIdx = questions.findIndex((q) => q.localId === over.id);
    if (oldIdx !== -1 && newIdx !== -1) {
      onChange(arrayMove(questions, oldIdx, newIdx));
    }
  };

  const addQuestion = (type: QuestionType = "single_choice") => {
    onChange([...questions, createEmptyQuestion(type)]);
  };

  const applySyntaxToVisual = () => {
    if (parsedSyntax.errors.length > 0 || parsedSyntax.questions.length === 0) return;
    onChange(parsedSyntax.questions);
    setEditorTab("visual");
  };

  const uncertainCount = questions.filter(
    (q) =>
      Array.isArray(q.metadata?.import_warnings) &&
      (q.metadata.import_warnings as string[]).length > 0
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={editorTab === "visual" ? "default" : "outline"}
            size="sm"
            onClick={() => setEditorTab("visual")}
          >
            <LayoutList className="h-4 w-4" />
            Soạn thảo trực quan ({questions.length})
          </Button>
          <Button
            type="button"
            variant={editorTab === "syntax" ? "default" : "outline"}
            size="sm"
            onClick={() => {
              if (questions.length > 0 && editorTab === "visual") {
                setSyntaxText(serializeToQuickSyntax(questions));
              }
              setEditorTab("syntax");
            }}
          >
            <Code2 className="h-4 w-4" />
            Nhập nhanh bằng cú pháp
          </Button>
          <Button
            type="button"
            variant={editorTab === "preview" ? "default" : "outline"}
            size="sm"
            onClick={() => setEditorTab("preview")}
          >
            <Eye className="h-4 w-4" />
            Xem trước đề
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {uncertainCount > 0 ? (
            <Badge variant="warning" className="gap-1">
              <AlertTriangle className="h-3 w-3" />
              {uncertainCount} câu cần rà soát
            </Badge>
          ) : questions.length > 0 ? (
            <Badge variant="success" className="gap-1">
              <CheckCircle2 className="h-3 w-3" />
              Tổng{" "}
              {questions.reduce((s, q) => s + Number(q.points || 0), 0)} điểm
            </Badge>
          ) : null}
        </div>
      </div>

      {editorTab === "visual" ? (
        <div className="space-y-4">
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
                {questions.map((q, idx) => (
                  <SortableQuestionCard
                    key={q.localId}
                    question={q}
                    index={idx}
                    examId={examId}
                    onChange={(updated) => {
                      onChange(questions.map((item, i) => (i === idx ? updated : item)));
                    }}
                    onDelete={() => {
                      onChange(questions.filter((_, i) => i !== idx));
                    }}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <Card className="border-dashed">
            <CardContent className="flex flex-wrap items-center gap-2 p-4">
              <span className="text-xs font-medium text-muted-foreground mr-1">
                Thêm nhanh câu hỏi:
              </span>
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
              ).map((type) => (
                <Button
                  key={type}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => addQuestion(type)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {QUESTION_TYPE_LABELS[type]}
                </Button>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {editorTab === "syntax" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Soạn thảo bằng cú pháp nhanh</CardTitle>
              <CardDescription>
                Dùng <code>Câu N: ...</code>, các đáp án <code>A.</code> <code>B.</code>, <code>ANSWER: A</code> và <code>POINT: 1</code>. Hỗ trợ công thức KaTeX <code>$...$</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={16}
                value={syntaxText}
                onChange={(e) => setSyntaxText(e.target.value)}
                className="font-mono text-xs leading-relaxed"
                placeholder={SAMPLE_SYNTAX}
              />

              {/* Highlighted line gutter preview */}
              <div className="max-h-44 overflow-y-auto rounded-xl border border-border bg-muted/30 p-2.5 font-mono text-[11px] space-y-1">
                {syntaxText.split(/\r?\n/).map((rawLine, idx) => {
                  const ann = parsedSyntax.annotations[idx];
                  const kindClass =
                    ann?.kind === "question"
                      ? "text-primary font-semibold"
                      : ann?.kind === "option"
                        ? "text-foreground"
                        : ann?.kind === "answer"
                          ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                          : ann?.kind === "point"
                            ? "text-amber-600 dark:text-amber-400"
                            : ann?.kind === "error"
                              ? "bg-destructive/15 text-destructive font-semibold px-1 rounded"
                              : "text-muted-foreground";
                  return (
                    <div key={idx} className="flex gap-2">
                      <span className="w-6 shrink-0 text-right text-muted-foreground/60 select-none">
                        {idx + 1}
                      </span>
                      <span className={kindClass}>{rawLine || " "}</span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Xem trước &amp; Kiểm tra cú pháp ({parsedSyntax.questions.length} câu)
              </CardTitle>
              <CardDescription>
                Phát hiện lỗi cú pháp, đáp án thiếu hoặc phương án trùng trước khi áp dụng.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {parsedSyntax.errors.length > 0 ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive space-y-1">
                  <p className="font-semibold">Lỗi cú pháp ({parsedSyntax.errors.length}):</p>
                  {parsedSyntax.errors.map((err, i) => (
                    <p key={i}>• {err}</p>
                  ))}
                </div>
              ) : null}

              {parsedSyntax.warnings.length > 0 ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  <p className="font-semibold">Cảnh báo ({parsedSyntax.warnings.length}):</p>
                  {parsedSyntax.warnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              ) : null}

              <div className="max-h-80 overflow-y-auto space-y-2.5">
                {parsedSyntax.questions.map((pq, i) => (
                  <div
                    key={pq.localId}
                    className="rounded-xl border border-border bg-muted/20 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary">
                        Câu {i + 1} ({QUESTION_TYPE_LABELS[pq.question_type]})
                      </span>
                      <Badge variant="outline">{pq.points} điểm</Badge>
                    </div>
                    <RichTextRenderer doc={pq.prompt_json} />
                    {pq.options.length > 0 ? (
                      <div className="grid gap-1 pl-2">
                        {pq.options.map((o) => (
                          <div
                            key={o.localId}
                            className={
                              o.is_correct
                                ? "font-semibold text-emerald-600 dark:text-emerald-400"
                                : "text-muted-foreground"
                            }
                          >
                            {o.label}. {o.content_text} {o.is_correct ? "✓" : ""}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="button"
                  onClick={applySyntaxToVisual}
                  disabled={parsedSyntax.errors.length > 0 || parsedSyntax.questions.length === 0}
                  className="flex-1"
                >
                  Chuyển sang Trình soạn trực quan ({parsedSyntax.questions.length} câu)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditorTab("visual")}
                >
                  Hủy
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {editorTab === "preview" ? (
        <div className="space-y-3">
          {questions.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                Chưa có câu hỏi nào để xem trước.
              </CardContent>
            </Card>
          ) : (
            questions.map((q, idx) => (
              <Card key={q.localId}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="default">Câu {idx + 1}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {QUESTION_TYPE_LABELS[q.question_type]} • {q.points} điểm
                    </span>
                  </div>
                  <div className="text-sm">
                    <RichTextRenderer doc={q.prompt_json} fallbackText={q.prompt_text} />
                  </div>
                  {q.options.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt) => (
                        <div
                          key={opt.localId}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            opt.is_correct
                              ? "border-emerald-500/50 bg-emerald-500/10 font-medium"
                              : "border-border"
                          }`}
                        >
                          <span className="font-semibold mr-1.5">{opt.label}.</span>
                          <RichTextRenderer
                            doc={opt.content_json}
                            fallbackText={opt.content_text}
                            className="inline"
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
