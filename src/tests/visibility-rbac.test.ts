import { describe, expect, it } from "vitest";
import {
  canStudentViewCorrectAnswers,
  canStudentViewScore,
} from "@/features/grading/visibility";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";

describe("result visibility rules", () => {
  const pastDue = "2020-01-01T00:00:00Z";
  const futureDue = "2099-01-01T00:00:00Z";
  const now = new Date("2026-06-01T00:00:00Z");

  it("enforces immediate_score_only without exposing correct answers", () => {
    const policy = {
      result_visibility: "immediate_score_only" as const,
      results_released: false,
      due_at: futureDue,
    };
    expect(canStudentViewScore(policy, now)).toBe(true);
    expect(canStudentViewCorrectAnswers(policy, now)).toBe(false);
  });

  it("withholds score and answers until deadline for after_deadline_with_answers", () => {
    const before = {
      result_visibility: "after_deadline_with_answers" as const,
      results_released: false,
      due_at: futureDue,
    };
    expect(canStudentViewScore(before, now)).toBe(false);
    expect(canStudentViewCorrectAnswers(before, now)).toBe(false);

    const after = { ...before, due_at: pastDue };
    expect(canStudentViewScore(after, now)).toBe(true);
    expect(canStudentViewCorrectAnswers(after, now)).toBe(true);
  });

  it("releases both score and answers when teacher manually releases", () => {
    const policy = {
      result_visibility: "manual_release" as const,
      results_released: true,
      due_at: futureDue,
    };
    expect(canStudentViewScore(policy, now)).toBe(true);
    expect(canStudentViewCorrectAnswers(policy, now)).toBe(true);
  });
});

describe("RBAC role helpers", () => {
  it("checks roles accurately", () => {
    const teacher = { roles: ["teacher" as const] };
    const student = { roles: ["student" as const] };
    const admin = { roles: ["school_admin" as const] };

    expect(hasRole(teacher, "teacher")).toBe(true);
    expect(hasRole(teacher, "student")).toBe(false);
    expect(hasRole(student, "student")).toBe(true);
    expect(isSchoolAdmin(admin)).toBe(true);
    expect(isSchoolAdmin(student)).toBe(false);
  });
});
