import { describe, expect, it, vi } from "vitest";
import {
  hashAssignmentPassword,
  verifyAssignmentPassword,
} from "../lib/security/assignment-password";
import {
  buildOptionOrderMap,
  computeOfficialScore,
  resolveStudentResultAccess,
  shuffleQuestionsPreservingReadingGroups,
  shuffleWithinReadingGroups,
} from "../features/grading/exam-policies";

describe("Assignment password hashing (scrypt)", () => {
  it("hashes password with random salt and verifies exact match in constant time", () => {
    const hash1 = hashAssignmentPassword("Toan12A1@2026");
    const hash2 = hashAssignmentPassword("Toan12A1@2026");

    expect(hash1).not.toEqual(hash2);
    expect(hash1).not.toContain("Toan12A1@2026");
    expect(verifyAssignmentPassword("Toan12A1@2026", hash1)).toBe(true);
    expect(verifyAssignmentPassword("Toan12A1@2026", hash2)).toBe(true);
    expect(verifyAssignmentPassword("wrong-pass", hash1)).toBe(false);
    expect(verifyAssignmentPassword("Toan12A1@2026", null)).toBe(false);
    expect(verifyAssignmentPassword("Toan12A1@2026", "malformed")).toBe(false);
  });
});

describe("Scoring methods (computeOfficialScore)", () => {
  const ordered = [6.5, 8.25, 7.0];

  it("computes highest, latest, first, and average scores accurately", () => {
    expect(computeOfficialScore(ordered, "highest")).toBe(8.25);
    expect(computeOfficialScore(ordered, "latest")).toBe(7.0);
    expect(computeOfficialScore(ordered, "first")).toBe(6.5);
    expect(computeOfficialScore(ordered, "average")).toBe(7.25);
    expect(computeOfficialScore([], "highest")).toBeNull();
  });
});

describe("Question & option randomization preserving Reading Groups", () => {
  it("keeps reading group questions contiguous and in original relative order", () => {
    const input = [
      { id: "q1", reading_group_id: null },
      { id: "rg1_a", reading_group_id: "rg1" },
      { id: "rg1_b", reading_group_id: "rg1" },
      { id: "rg1_c", reading_group_id: "rg1" },
      { id: "q2", reading_group_id: null },
      { id: "rg2_a", reading_group_id: "rg2" },
      { id: "rg2_b", reading_group_id: "rg2" },
    ];

    for (let trial = 0; trial < 20; trial++) {
      const result = shuffleQuestionsPreservingReadingGroups(input);
      expect(result).toHaveLength(input.length);
      expect(new Set(result).size).toBe(input.length);

      const rg1Start = result.indexOf("rg1_a");
      expect(result.slice(rg1Start, rg1Start + 3)).toEqual(["rg1_a", "rg1_b", "rg1_c"]);

      const rg2Start = result.indexOf("rg2_a");
      expect(result.slice(rg2Start, rg2Start + 2)).toEqual(["rg2_a", "rg2_b"]);
    }
  });

  it("shuffles only the enabled group in its existing positions", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const input = [
      { id: "a1", reading_group_id: "a" }, { id: "a2", reading_group_id: "a" },
      { id: "solo", reading_group_id: null },
      { id: "b1", reading_group_id: "b" }, { id: "b2", reading_group_id: "b" },
    ];
    try {
      expect(shuffleWithinReadingGroups(input, (id) => id === "a").map((q) => q.id))
        .toEqual(["a2", "a1", "solo", "b1", "b2"]);
    } finally {
      random.mockRestore();
    }
  });

  it("preserves all original option IDs when building per-attempt option_order_map", () => {
    const map = buildOptionOrderMap([
      { id: "q1", option_ids: ["opt1", "opt2", "opt3", "opt4"] },
      { id: "q2", option_ids: [] },
    ]);

    expect(Object.keys(map)).toEqual(["q1"]);
    expect([...map.q1].sort()).toEqual(["opt1", "opt2", "opt3", "opt4"]);
  });
});

describe("Student result permission & release schedule", () => {
  const now = new Date("2026-12-10T10:00:00Z");

  it("enforces permission levels and prevent_answer_review", () => {
    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "none",
          result_release_mode: "immediate",
        },
        now
      )
    ).toEqual({
      canViewScore: false,
      canViewAnswers: false,
      canViewExplanations: false,
    });

    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_only",
          result_release_mode: "immediate",
        },
        now
      )
    ).toEqual({
      canViewScore: true,
      canViewAnswers: false,
      canViewExplanations: false,
    });

    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_answers_and_explanations",
          result_release_mode: "immediate",
          prevent_answer_review: true,
        },
        now
      )
    ).toEqual({
      canViewScore: true,
      canViewAnswers: false,
      canViewExplanations: false,
    });

    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_answers_and_explanations",
          result_release_mode: "immediate",
          prevent_answer_review: false,
        },
        now
      )
    ).toEqual({
      canViewScore: true,
      canViewAnswers: true,
      canViewExplanations: true,
    });
  });

  it("enforces after_teacher_release and scheduled release timestamps", () => {
    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_and_answers",
          result_release_mode: "after_teacher_release",
          results_released: false,
        },
        now
      )
    ).toEqual({
      canViewScore: false,
      canViewAnswers: false,
      canViewExplanations: false,
    });

    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_and_answers",
          result_release_mode: "after_teacher_release",
          results_released: true,
        },
        now
      )
    ).toEqual({
      canViewScore: true,
      canViewAnswers: true,
      canViewExplanations: false,
    });

    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_and_answers",
          result_release_mode: "scheduled",
          result_release_at: "2026-12-10T11:00:00Z",
        },
        now
      ).canViewScore
    ).toBe(false);

    expect(
      resolveStudentResultAccess(
        {
          student_result_permission: "score_and_answers",
          result_release_mode: "scheduled",
          result_release_at: "2026-12-10T09:00:00Z",
        },
        now
      ).canViewScore
    ).toBe(true);
  });
});
