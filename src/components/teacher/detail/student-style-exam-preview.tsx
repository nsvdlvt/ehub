"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Flag, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import {
  formatFractionAsDecimal,
  parseDecimalToFraction,
  sumFractions,
  type RationalScore,
} from "@/features/grading/rational";

const ZERO_FRACTION: RationalScore = { numerator: "0", denominator: "1" };
import { cn } from "@/lib/utils/cn";
import type { RichTextDoc } from "@/types/database";

export interface PreviewQuestion {
  id: string;
  displayOrder: number;
  questionType: string;
  promptText: string;
  promptJson: RichTextDoc | null;
  explanationJson: RichTextDoc | null;
  exactScore: RationalScore;
  readingGroup: {
    id: string;
    title: string | null;
    instructions: string | null;
    passageContent: RichTextDoc | null;
    passageText: string | null;
  } | null;
  options: Array<{
    id: string;
    label: string;
    contentText: string;
    contentJson: RichTextDoc | null;
    isCorrect: boolean;
  }>;
}

function displayStem(text: string): string {
  const t = text.trim();
  return /^(Question|Câu)\s+\d+$/i.test(t) ? `${t}:` : t;
}

export function StudentStyleExamPreview({
  title,
  durationMinutes,
  questions,
  exitHref,
}: {
  title: string;
  durationMinutes: number;
  questions: PreviewQuestion[];
  exitHref: string;
}) {
  const [selectedByQ, setSelectedByQ] = useState<Record<string, string[]>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [activeIdx, setActiveIdx] = useState(0);
  const [submitted, setSubmitted] = useState(false);

  const activeQ = questions[activeIdx] ?? questions[0] ?? null;

  const toggleOption = (q: PreviewQuestion, optionId: string) => {
    if (submitted) return;
    setSelectedByQ((prev) => {
      const cur = prev[q.id] ?? [];
      if (q.questionType === "multiple_choice") {
        const next = cur.includes(optionId)
          ? cur.filter((id) => id !== optionId)
          : [...cur, optionId];
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [optionId] };
    });
  };

  const previewResult = useMemo(() => {
    const maxFrac = sumFractions(
      questions.map((q) => q.exactScore ?? parseDecimalToFraction("1")!)
    );
    const earnedList: RationalScore[] = [];
    let correct = 0;

    for (const q of questions) {
      const correctIds = q.options
        .filter((o) => o.isCorrect)
        .map((o) => o.id)
        .sort();
      const chosenIds = [...(selectedByQ[q.id] ?? [])].sort();
      const ok =
        correctIds.length > 0 &&
        correctIds.length === chosenIds.length &&
        correctIds.every((id, i) => id === chosenIds[i]);
      if (ok) {
        correct += 1;
        earnedList.push(q.exactScore);
      }
    }

    const earnedFrac = earnedList.length > 0 ? sumFractions(earnedList) : ZERO_FRACTION;
    return {
      correct,
      total: questions.length,
      earnedDisplay: formatFractionAsDecimal(earnedFrac, 2),
      maxDisplay: formatFractionAsDecimal(maxFrac, 2),
    };
  }, [questions, selectedByQ]);

  const handleReset = () => {
    setSelectedByQ({});
    setFlaggedIds({});
    setSubmitted(false);
    setActiveIdx(0);
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-[#1e293b]">
      {/* Top Preview Exam Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#e2e4e8] bg-white px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={exitHref}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#e2e4e8] px-2.5 py-1.5 text-[12.5px] font-medium text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Thoát làm thử
          </Link>
          <span className="rounded bg-[#fffbeb] px-2 py-0.5 text-[11.5px] font-semibold text-[#b45309]">
            Chế độ Làm thử — Không lưu bài & không ảnh hưởng bảng điểm
          </span>
          <h1 className="hidden truncate text-[15px] font-semibold sm:block">
            {title}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-[13px] font-medium text-[#64748b] sm:inline">
            Thời lượng: {durationMinutes} phút
          </span>
          {submitted ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleReset}
              className="h-9 rounded-[6px]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Làm lại thử
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => setSubmitted(true)}
              className="h-9 rounded-[6px] bg-[#2188db] hover:bg-[#2563eb]"
            >
              <Play className="h-3.5 w-3.5" />
              Xem kết quả làm thử
            </Button>
          )}
        </div>
      </header>

      {/* Body Split (Passage left if grouped + Active question middle + Answer Sheet right) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {activeQ?.readingGroup ? (
          <section className="hidden w-[40%] shrink-0 overflow-y-auto ehub-scroll border-r border-[#e2e4e8] bg-[#f8fafc] p-5 lg:block">
            <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-[#2188db]">
              {activeQ.readingGroup.title || "Đề bài chung"}
            </p>
            {activeQ.readingGroup.instructions ? (
              <p className="mb-3 text-[13px] font-medium text-[#1e293b]">
                {activeQ.readingGroup.instructions}
              </p>
            ) : null}
            <div className="text-[14px] leading-relaxed text-[#334155]">
              <RichTextRenderer
                doc={activeQ.readingGroup.passageContent}
                fallbackText={activeQ.readingGroup.passageText ?? ""}
              />
            </div>
          </section>
        ) : null}

        {/* Active Question Area */}
        <section className="min-w-0 flex-1 overflow-y-auto ehub-scroll p-6">
          {submitted ? (
            <div className="mb-5 flex items-center justify-between rounded-[6px] border border-[#169447]/30 bg-[#f0fdf4] p-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-[#169447]" />
                <div>
                  <p className="text-[14px] font-semibold text-[#169447]">
                    Kết quả làm thử: {previewResult.earnedDisplay}/{previewResult.maxDisplay} điểm
                  </p>
                  <p className="text-[12.5px] text-[#334155]">
                    Đúng {previewResult.correct}/{previewResult.total} câu (chỉ mô phỏng tại trình duyệt).
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {activeQ ? (
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-[#2188db]">
                  Câu {activeQ.displayOrder}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setFlaggedIds((prev) => ({
                      ...prev,
                      [activeQ.id]: !prev[activeQ.id],
                    }))
                  }
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[5px] border px-2.5 py-1 text-[12px]",
                    flaggedIds[activeQ.id]
                      ? "border-amber-400 bg-amber-50 text-amber-700"
                      : "border-[#e2e4e8] text-[#64748b]"
                  )}
                >
                  <Flag className="h-3.5 w-3.5" />
                  Đánh dấu
                </button>
              </div>

              {activeQ.readingGroup ? (
                <div className="rounded-[6px] border border-[#e2e4e8] bg-[#f8fafc] p-3.5 text-[13px] lg:hidden">
                  <p className="mb-1 font-semibold text-[#2188db]">
                    {activeQ.readingGroup.title || "Đề bài chung"}
                  </p>
                  <RichTextRenderer
                    doc={activeQ.readingGroup.passageContent}
                    fallbackText={activeQ.readingGroup.passageText ?? ""}
                  />
                </div>
              ) : null}

              <div className="text-[15px] leading-relaxed text-[#1e293b]">
                <RichTextRenderer
                  doc={activeQ.promptJson}
                  fallbackText={displayStem(activeQ.promptText)}
                />
              </div>

              <div className="space-y-2">
                {activeQ.options.map((opt, oIdx) => {
                  const chosen = (selectedByQ[activeQ.id] ?? []).includes(opt.id);
                  const letter = opt.label || String.fromCharCode(65 + oIdx);
                  const showCorrect = submitted && opt.isCorrect;
                  const showWrong = submitted && chosen && !opt.isCorrect;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleOption(activeQ, opt.id)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-[6px] border px-3.5 py-2.5 text-left text-[14px] transition-colors",
                        showCorrect
                          ? "border-[#169447] bg-[#f0fdf4]"
                          : showWrong
                            ? "border-[#f44336] bg-red-50"
                            : chosen
                              ? "border-[#2188db] bg-[#e3f1fc]"
                              : "border-[#e2e4e8] bg-white hover:bg-[#f8fafc]"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[12.5px] font-semibold",
                          showCorrect
                            ? "border-[#169447] bg-[#169447] text-white"
                            : showWrong
                              ? "border-[#f44336] bg-[#f44336] text-white"
                              : chosen
                                ? "border-[#2188db] bg-[#2188db] text-white"
                                : "border-[#d5d7db] text-[#475569]"
                        )}
                      >
                        {letter}
                      </span>
                      <div className="min-w-0 flex-1">
                        <RichTextRenderer
                          doc={opt.contentJson}
                          fallbackText={opt.contentText}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {submitted && activeQ.explanationJson ? (
                <div className="rounded-[6px] border border-[#e2e4e8] bg-[#fffbeb] p-3.5 text-[13px] text-[#334155]">
                  <p className="mb-1 text-[11.5px] font-semibold uppercase text-[#b45309]">
                    Giải thích
                  </p>
                  <RichTextRenderer doc={activeQ.explanationJson} />
                </div>
              ) : null}

              <div className="flex justify-between pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={activeIdx === 0}
                  onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                  className="rounded-[6px]"
                >
                  Câu trước
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={activeIdx >= questions.length - 1}
                  onClick={() =>
                    setActiveIdx((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="rounded-[6px]"
                >
                  Câu tiếp theo
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-center text-[13px] text-[#858585]">
              Bài tập chưa có câu hỏi trắc nghiệm.
            </p>
          )}
        </section>

        {/* Right Answer Sheet Navigator */}
        <aside className="hidden w-[250px] shrink-0 flex-col border-l border-[#e2e4e8] bg-white p-4 md:flex">
          <p className="mb-3 text-[13px] font-semibold text-[#1e293b]">
            Phiếu trả lời ({Object.values(selectedByQ).filter((v) => v.length > 0).length}/
            {questions.length})
          </p>
          <div className="grid grid-cols-5 gap-1.5 overflow-y-auto ehub-scroll">
            {questions.map((q, idx) => {
              const answered = (selectedByQ[q.id] ?? []).length > 0;
              const isCurrent = idx === activeIdx;
              const isFlagged = Boolean(flaggedIds[q.id]);

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    "relative h-8 rounded-[5px] border text-[12px] font-medium transition-colors",
                    isCurrent
                      ? "border-[#2188db] ring-2 ring-[#2188db]/30"
                      : "border-[#e2e4e8]",
                    answered
                      ? "bg-[#2188db] text-white"
                      : "bg-white text-[#334155] hover:bg-[#f8fafc]"
                  )}
                >
                  {q.displayOrder}
                  {isFlagged ? (
                    <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-amber-400" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
