import { describe, expect, it } from "vitest";
import { parseExamTextIntoQuestions } from "@/features/imports/ocr-provider";
import { parseQuickSyntax } from "@/features/imports/syntax-parser";
import { computeAssignmentAnalytics } from "@/features/analytics/metrics";

describe("parseExamTextIntoQuestions", () => {
  it("parses numbered questions, choices, and answer keys", () => {
    const sample = `
1. What is the derivative of x^2?
A. x
B. 2x
C. x^2
D. 2
Answer: B

2. Explain Newton's second law.
    `;

    const parsed = parseExamTextIntoQuestions(sample);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].question_type).toBe("single_choice");
    expect(parsed[0].options).toHaveLength(4);
    expect(parsed[0].options.find((o) => o.is_correct)?.label).toBe("B");
    expect(parsed[1].question_type).toBe("short_answer");
  });

  it("parses Vietnamese questions without guessing answers when omitted", () => {
    const sample = `
Câu 1. Cho hàm số y = x^2 + 1
A. 10   B. 8   C. 80   D. 18
`;
    const parsed = parseExamTextIntoQuestions(sample);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].options).toHaveLength(4);
    expect(parsed[0].options.every((o) => o.is_correct === false)).toBe(true);
    expect(parsed[0].warnings?.length).toBeGreaterThan(0);
  });
});

describe("parseQuickSyntax", () => {
  it("parses quick syntax blocks with ANSWER and POINT and catches syntax issues", () => {
    const valid = `
Câu 1: Thủ đô Việt Nam là gì?
A. Hà Nội
B. Đà Nẵng
ANSWER: A
POINT: 2
`;
    const res = parseQuickSyntax(valid);
    expect(res.errors).toHaveLength(0);
    expect(res.questions).toHaveLength(1);
    expect(res.questions[0].points).toBe(2);
    expect(res.questions[0].options.find((o) => o.is_correct)?.label).toBe("A");

    const invalid = `
Câu 1: Lỗi trùng đáp án
A. 1
A. 2
ANSWER: Z
`;
    const errRes = parseQuickSyntax(invalid);
    expect(errRes.errors.length).toBeGreaterThan(0);
  });
});

describe("computeAssignmentAnalytics", () => {
  it("computes average, high, low, completion rate, and grade buckets", () => {
    const stats = computeAssignmentAnalytics(
      [
        { totalScore: 90, maxScore: 100 },
        { totalScore: 75, maxScore: 100 },
        { totalScore: 45, maxScore: 100 },
      ],
      4
    );

    expect(stats.averageScore).toBe(70);
    expect(stats.highestScore).toBe(90);
    expect(stats.lowestScore).toBe(45);
    expect(stats.completionRate).toBe(75);
    expect(stats.distribution).toEqual([
      { bucket: "0-49%", count: 1 },
      { bucket: "50-69%", count: 0 },
      { bucket: "70-84%", count: 1 },
      { bucket: "85-100%", count: 1 },
    ]);
  });
});
