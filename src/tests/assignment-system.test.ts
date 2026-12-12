import { describe, expect, it } from "vitest";
import {
  calculateAttemptScore,
  distributeScores,
  formatFractionAsDecimal,
  officialScore,
  parseDecimalToFraction,
  sumFractions,
  validateTotalScore,
} from "@/features/grading/rational";
import { shuffleQuestionsPreservingReadingGroups } from "@/features/grading/exam-policies";
import {
  canStudentViewCorrectAnswers,
  canStudentViewExplanations,
  canStudentViewScore,
} from "@/features/grading/visibility";
import { isInteractiveMode } from "@/features/grading/interactive-mode";

describe("Spec Section 127: Exact rational scoring & gradebook precision", () => {
  it("distributes 10/3, 10/43, 10/64, 10/80, and 20/37 without floating-point drift", () => {
    for (const [maxPoints, qCount] of [
      [10, 3],
      [10, 43],
      [10, 64],
      [10, 80],
      [20, 37],
    ] as const) {
      const target = parseDecimalToFraction(String(maxPoints))!;
      const items = Array.from({ length: qCount }, () => ({ points: 1 }));
      const shares = distributeScores(target, items);
      expect(shares.length).toBe(qCount);
      expect(validateTotalScore(shares, target)).toBe(true);

      const summed = sumFractions(shares);
      expect(summed.numerator).toBe(target.numerator);
      expect(summed.denominator).toBe(target.denominator);
    }
  });

  it("computes exact fractional scores for 45/64 * 10 = 225/32 (7.03) without rounding stored truth", () => {
    const target = parseDecimalToFraction("10")!;
    const shares = distributeScores(
      target,
      Array.from({ length: 64 }, () => ({ points: 1 }))
    );
    expect(shares[0]).toEqual({ numerator: "5", denominator: "32" });
    expect(formatFractionAsDecimal(shares[0]!, 4)).toBe("0.1563");

    const earned = calculateAttemptScore(
      shares.map((maximum, idx) => ({
        correct: idx < 45,
        maximum,
      }))
    );
    expect(earned).toEqual({ numerator: "225", denominator: "32" });
    expect(formatFractionAsDecimal(earned, 2)).toBe("7.03");
  });

  it("computes exact official gradebook score under highest, latest, first, and average policies", () => {
    const attempts = [
      parseDecimalToFraction("6")!,
      parseDecimalToFraction("9")!,
      parseDecimalToFraction("7")!,
    ];

    expect(formatFractionAsDecimal(officialScore(attempts, "first"), 2)).toBe("6");
    expect(formatFractionAsDecimal(officialScore(attempts, "latest"), 2)).toBe("7");
    expect(formatFractionAsDecimal(officialScore(attempts, "highest"), 2)).toBe("9");

    const avg = officialScore(attempts, "average");
    expect(avg).toEqual({ numerator: "22", denominator: "3" });
    expect(formatFractionAsDecimal(avg, 2)).toBe("7.33");
  });
});

describe("Spec Section 127: Reading Group shuffle integrity", () => {
  it("never moves questions across Reading Group boundaries during group-preserving shuffle", () => {
    const questions = [
      { id: "g1-q1", reading_group_id: "rg1", order_index: 0 },
      { id: "g1-q2", reading_group_id: "rg1", order_index: 1 },
      { id: "ind-1", reading_group_id: null, order_index: 2 },
      { id: "g2-q1", reading_group_id: "rg2", order_index: 3 },
      { id: "g2-q2", reading_group_id: "rg2", order_index: 4 },
    ];

    const shuffledIds = shuffleQuestionsPreservingReadingGroups(questions);
    expect(shuffledIds.length).toBe(5);
    const idx1a = shuffledIds.indexOf("g1-q1");
    const idx1b = shuffledIds.indexOf("g1-q2");
    const idx2a = shuffledIds.indexOf("g2-q1");
    const idx2b = shuffledIds.indexOf("g2-q2");

    // Group members must remain strictly adjacent (contiguous block)
    expect(Math.abs(idx1a - idx1b)).toBe(1);
    expect(Math.abs(idx2a - idx2b)).toBe(1);
  });
});

describe("Spec Section 127: Interactive mode detection & result permissions", () => {
  it("recognizes all interactive assignment variants for automatic grading and ResultView routing", () => {
    expect(isInteractiveMode("interactive")).toBe(true);
    expect(isInteractiveMode("interactive_import")).toBe(true);
    expect(isInteractiveMode("interactive_manual")).toBe(true);
    expect(isInteractiveMode("original_document")).toBe(false);
    expect(isInteractiveMode("mixed")).toBe(false);
  });

  it("enforces none, score_only, score_and_answers, and score_answers_and_explanations permissions", () => {
    const base = {
      result_visibility: "immediate_score_only" as const,
      results_released: false,
      due_at: "2099-01-01T00:00:00Z",
      result_release_mode: "immediate" as const,
    };

    const hidden = { ...base, student_result_permission: "none" as const };
    expect(canStudentViewScore(hidden)).toBe(false);

    const scoreOnly = { ...base, student_result_permission: "score_only" as const };
    expect(canStudentViewScore(scoreOnly)).toBe(true);
    expect(canStudentViewCorrectAnswers(scoreOnly)).toBe(false);
    expect(canStudentViewExplanations(scoreOnly)).toBe(false);

    const withAnswers = { ...base, student_result_permission: "score_and_answers" as const };
    expect(canStudentViewScore(withAnswers)).toBe(true);
    expect(canStudentViewCorrectAnswers(withAnswers)).toBe(true);
    expect(canStudentViewExplanations(withAnswers)).toBe(false);

    const full = {
      ...base,
      student_result_permission: "score_answers_and_explanations" as const,
    };
    expect(canStudentViewExplanations(full)).toBe(true);
  });
});
