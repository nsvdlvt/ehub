import type { ResultVisibilityMode } from "@/types/database";
import {
  resolveStudentResultAccess,
  type ResultReleaseMode,
  type StudentResultPermission,
} from "@/features/grading/exam-policies";

export interface VisibilityPolicyInput {
  result_visibility: ResultVisibilityMode;
  results_released: boolean;
  due_at: string | null;
  student_result_permission?: StudentResultPermission | null;
  result_release_mode?: ResultReleaseMode | null;
  result_release_at?: string | null;
  prevent_answer_review?: boolean | null;
}

export function isAfterDeadline(dueAt: string | null, now = new Date()): boolean {
  if (!dueAt) return false;
  return new Date(dueAt).getTime() <= now.getTime();
}

export function canStudentViewScore(
  assignment: VisibilityPolicyInput,
  now = new Date()
): boolean {
  if (assignment.student_result_permission || assignment.result_release_mode) {
    return resolveStudentResultAccess(assignment, now).canViewScore;
  }
  if (assignment.results_released) return true;

  switch (assignment.result_visibility) {
    case "immediate_score_only":
    case "immediate_with_answers":
      return true;
    case "after_deadline_score_only":
    case "after_deadline_with_answers":
      return isAfterDeadline(assignment.due_at, now);
    case "manual_release":
    default:
      return false;
  }
}

export function canStudentViewCorrectAnswers(
  assignment: VisibilityPolicyInput,
  now = new Date()
): boolean {
  if (assignment.prevent_answer_review) return false;
  if (assignment.student_result_permission || assignment.result_release_mode) {
    return resolveStudentResultAccess(assignment, now).canViewAnswers;
  }
  if (assignment.results_released) return true;

  switch (assignment.result_visibility) {
    case "immediate_with_answers":
      return true;
    case "after_deadline_with_answers":
      return isAfterDeadline(assignment.due_at, now);
    case "immediate_score_only":
    case "after_deadline_score_only":
    case "manual_release":
    default:
      return false;
  }
}

export function canStudentViewExplanations(
  assignment: VisibilityPolicyInput,
  now = new Date()
): boolean {
  if (assignment.prevent_answer_review) return false;
  if (assignment.student_result_permission || assignment.result_release_mode) {
    return resolveStudentResultAccess(assignment, now).canViewExplanations;
  }
  return canStudentViewCorrectAnswers(assignment, now);
}
