import { describe, expect, it } from "vitest";
import { gradeSingleQuestion, type GradableQuestion } from "@/features/grading/auto-grader";

describe("gradeSingleQuestion", () => {
  it("grades single_choice and true_false correctly", () => {
    const q: GradableQuestion = {
      id: "q1",
      question_type: "single_choice",
      points: 2,
      answer_key: {},
      options: [
        { id: "o1", is_correct: false, match_target: null, order_index: 0 },
        { id: "o2", is_correct: true, match_target: null, order_index: 1 },
      ],
    };

    expect(gradeSingleQuestion(q, { selected_option_id: "o2" })).toMatchObject({
      requiresManualGrading: false,
      isCorrect: true,
      pointsAwarded: 2,
    });

    expect(gradeSingleQuestion(q, { selected_option_id: "o1" })).toMatchObject({
      requiresManualGrading: false,
      isCorrect: false,
      pointsAwarded: 0,
    });
  });

  it("requires exact set match for multiple_choice", () => {
    const q: GradableQuestion = {
      id: "q2",
      question_type: "multiple_choice",
      points: 3,
      answer_key: {},
      options: [
        { id: "o1", is_correct: true, match_target: null, order_index: 0 },
        { id: "o2", is_correct: false, match_target: null, order_index: 1 },
        { id: "o3", is_correct: true, match_target: null, order_index: 2 },
      ],
    };

    expect(
      gradeSingleQuestion(q, { selected_option_ids: ["o1", "o3"] })
    ).toMatchObject({ isCorrect: true, pointsAwarded: 3 });

    expect(
      gradeSingleQuestion(q, { selected_option_ids: ["o1"] })
    ).toMatchObject({ isCorrect: false, pointsAwarded: 0 });
  });

  it("grades fill_in_blank respecting case_sensitive flag", () => {
    const insensitiveQ: GradableQuestion = {
      id: "q3",
      question_type: "fill_in_blank",
      points: 1,
      answer_key: { accepted_answers: ["Photosynthesis"], case_sensitive: false },
      options: [],
    };
    expect(
      gradeSingleQuestion(insensitiveQ, { text_value: "  photosynthesis " })
    ).toMatchObject({ isCorrect: true, pointsAwarded: 1 });

    const sensitiveQ: GradableQuestion = {
      ...insensitiveQ,
      answer_key: { accepted_answers: ["NaCl"], case_sensitive: true },
    };
    expect(
      gradeSingleQuestion(sensitiveQ, { text_value: "nacl" })
    ).toMatchObject({ isCorrect: false, pointsAwarded: 0 });
  });

  it("grades matching and ordering deterministically", () => {
    const matchQ: GradableQuestion = {
      id: "q4",
      question_type: "matching",
      points: 4,
      answer_key: {},
      options: [
        { id: "m1", is_correct: true, match_target: "Paris", order_index: 0 },
        { id: "m2", is_correct: true, match_target: "Tokyo", order_index: 1 },
      ],
    };

    expect(
      gradeSingleQuestion(matchQ, {
        matching_pairs: { m1: "Paris", m2: "Tokyo" },
      })
    ).toMatchObject({ isCorrect: true, pointsAwarded: 4 });

    const orderQ: GradableQuestion = {
      id: "q5",
      question_type: "ordering",
      points: 2,
      answer_key: {},
      options: [
        { id: "s2", is_correct: true, match_target: null, order_index: 1 },
        { id: "s1", is_correct: true, match_target: null, order_index: 0 },
      ],
    };

    expect(
      gradeSingleQuestion(orderQ, { ordered_option_ids: ["s1", "s2"] })
    ).toMatchObject({ isCorrect: true, pointsAwarded: 2 });
  });

  it("defers essay, short_answer, and file_upload to manual grading", () => {
    for (const type of ["essay", "short_answer", "file_upload"] as const) {
      const q: GradableQuestion = {
        id: `q-${type}`,
        question_type: type,
        points: 5,
        answer_key: {},
        options: [],
      };
      expect(gradeSingleQuestion(q, { text_value: "Sample" })).toMatchObject({
        requiresManualGrading: true,
        isCorrect: null,
        pointsAwarded: null,
        maxPoints: 5,
      });
    }
  });
});
