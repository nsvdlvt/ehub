"use client";
import {questionScore,formatFractionAsDecimal as fmt,sumFractions,calculateAttemptScore,type ScoreSettings} from "@/features/grading/rational";

import { useEffect, useState } from "react";
import { ExamQuestion } from "@/components/exam/exam-question";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { Button } from "@/components/ui/button";
import { gradeSingleQuestion, type GradableQuestion } from "@/features/grading/auto-grader";
import type { SanitizedStudentQuestion, StudentAnswerPayload } from "@/types/database";

export type PreviewQuestion = SanitizedStudentQuestion & GradableQuestion;

export function TeacherAttemptPreview({ questions, minutes }: {
  questions: PreviewQuestion[];
  minutes: number | null;
}) {
  const [answers, setAnswers] = useState<Record<string, StudentAnswerPayload>>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [remaining, setRemaining] = useState(minutes === null ? null : minutes * 60);
  const [submitted, setSubmitted] = useState(false);
  const finished = submitted || remaining === 0;

  useEffect(() => {
    if (finished || minutes === null) return;
    const deadline = Date.now() + minutes * 60000;
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finished, minutes]);

  const results = finished ? questions.map((q) => gradeSingleQuestion(q, answers[q.id])) : [];
  const weights=questions.map(q=>questionScore({points:q.points,...(q.metadata?.scoring as ScoreSettings)}));
  const score=calculateAttemptScore(results.map((r,i)=>({maximum:weights[i],correct:!!r.isCorrect})));
  const maximum=sumFractions(weights);
  const manual = results.filter((result) => result.requiresManualGrading).length;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-background p-3">
        <strong>Làm thử · Giáo viên</strong>
        {finished ? (
          <span>Điểm tự động {fmt(score)}/{fmt(maximum)} {manual>0&&(" · "+manual+" câu cần chấm tay")}</span>
        ) : <>
          {remaining !== null && <span className="tabular-nums">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</span>}
          <Button onClick={() => setSubmitted(true)}>Nộp thử</Button>
        </>}
      </div>
      {questions.map((question, index) => {
        const group = question.reading_group;
        return (
          <section key={question.id} className="space-y-2">
            {group && group.id !== questions[index - 1]?.reading_group_id && (
              <div className="rounded-lg border bg-muted/30 p-4">
                <h2 className="font-semibold">{group.title}</h2>
                <p>{group.instructions}</p>
                {group.passage_content ? <RichTextRenderer doc={group.passage_content} /> : group.passage_text}
              </div>
            )}
            <ExamQuestion attemptId={null} question={question} questionNumber={index + 1}
              answer={answers[question.id] ?? {}} disabled={finished} isFlagged={!!flags[question.id]}
              onAnswerChange={(answer) => setAnswers((previous) => ({ ...previous, [question.id]: answer }))}
              onToggleFlag={() => setFlags((previous) => ({ ...previous, [question.id]: !previous[question.id] }))} />
            {finished && <p className="text-sm font-medium">{results[index].requiresManualGrading ? "Cần chấm tay" : results[index].isCorrect ? "Đúng" : "Sai"}</p>}
          </section>
        );
      })}
    </div>
  );
}
