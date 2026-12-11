import type { QuestionType, StudentAnswerPayload } from "@/types/database";

export interface GradableOption {
  id: string;
  is_correct: boolean;
  match_target: string | null;
  order_index: number;
}

export interface GradableQuestion {
  id: string;
  question_type: QuestionType;
  points: number;
  answer_key: Record<string, unknown>;
  options: GradableOption[];
}

export interface QuestionGradeOutcome {
  questionId: string;
  requiresManualGrading: boolean;
  isCorrect: boolean | null;
  pointsAwarded: number | null;
  maxPoints: number;
}

export function gradeSingleQuestion(
  question: GradableQuestion,
  answerData: StudentAnswerPayload | null | undefined
): QuestionGradeOutcome {
  const maxPoints = Number(question.points || 0);
  const payload = answerData ?? {};

  switch (question.question_type) {
    case "single_choice":
    case "true_false": {
      const correctOpt = question.options.find((o) => o.is_correct);
      const isCorrect = Boolean(
        correctOpt && payload.selected_option_id && payload.selected_option_id === correctOpt.id
      );
      return {
        questionId: question.id,
        requiresManualGrading: false,
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        maxPoints,
      };
    }

    case "multiple_choice": {
      const correctIds = new Set(
        question.options.filter((o) => o.is_correct).map((o) => o.id)
      );
      const selectedIds = new Set(payload.selected_option_ids ?? []);
      const isCorrect =
        correctIds.size > 0 &&
        correctIds.size === selectedIds.size &&
        Array.from(correctIds).every((id) => selectedIds.has(id));
      return {
        questionId: question.id,
        requiresManualGrading: false,
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        maxPoints,
      };
    }

    case "fill_in_blank": {
      const accepted = Array.isArray(question.answer_key?.accepted_answers)
        ? (question.answer_key.accepted_answers as string[])
        : [];
      const caseSensitive = Boolean(question.answer_key?.case_sensitive);
      const raw = (payload.text_value ?? "").trim();
      const normalize = (val: string) => (caseSensitive ? val : val.toLowerCase());
      const isCorrect =
        raw.length > 0 &&
        accepted.some((ans) => normalize(ans.trim()) === normalize(raw));
      return {
        questionId: question.id,
        requiresManualGrading: false,
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        maxPoints,
      };
    }

    case "matching": {
      const pairs = payload.matching_pairs ?? {};
      const opts = question.options;
      const isCorrect =
        opts.length > 0 &&
        opts.every(
          (opt) =>
            opt.match_target !== null &&
            pairs[opt.id] !== undefined &&
            pairs[opt.id] === opt.match_target
        );
      return {
        questionId: question.id,
        requiresManualGrading: false,
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        maxPoints,
      };
    }

    case "ordering": {
      const expected = [...question.options]
        .sort((a, b) => a.order_index - b.order_index)
        .map((o) => o.id);
      const actual = payload.ordered_option_ids ?? [];
      const isCorrect =
        expected.length > 0 &&
        actual.length === expected.length &&
        expected.every((id, idx) => actual[idx] === id);
      return {
        questionId: question.id,
        requiresManualGrading: false,
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        maxPoints,
      };
    }

    case "short_answer":
    case "essay":
    case "file_upload":
    default:
      return {
        questionId: question.id,
        requiresManualGrading: true,
        isCorrect: null,
        pointsAwarded: null,
        maxPoints,
      };
  }
}
