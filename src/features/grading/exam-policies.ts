import {officialScore,parseDecimalToFraction,formatFractionAsDecimal} from "./rational";
export type ScoringMethod = "highest" | "latest" | "first" | "average";
export type StudentResultPermission =
  | "none"
  | "score_only"
  | "score_and_answers"
  | "score_answers_and_explanations";
export type ResultReleaseMode = "after_deadline" | "immediate" | "after_teacher_release" | "scheduled";

/**
 * Computes official student assignment score from ordered completed attempt scores (earliest -> latest).
 */
export function computeOfficialScore(
  orderedAttemptScores: number[],
  method: ScoringMethod
): number | null {
  if (orderedAttemptScores.length === 0) return null;
  return Number(formatFractionAsDecimal(officialScore(orderedAttemptScores.map(s=>parseDecimalToFraction(String(s))),method)));
}

function shuffleInPlace<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Shuffles question order while keeping questions linked to the same Reading Group together
 * in their original relative sequence so shared passages and blank references remain coherent.
 */
export function shuffleQuestionsPreservingReadingGroups(
  questions: Array<{ id: string; reading_group_id: string | null }>
): string[] {
  type Block = { key: string; ids: string[] };
  const blocks: Block[] = [];
  const groupBlockIndex = new Map<string, number>();

  for (const q of questions) {
    if (q.reading_group_id) {
      const existingIdx = groupBlockIndex.get(q.reading_group_id);
      if (existingIdx !== undefined) {
        blocks[existingIdx].ids.push(q.id);
      } else {
        groupBlockIndex.set(q.reading_group_id, blocks.length);
        blocks.push({ key: `rg:${q.reading_group_id}`, ids: [q.id] });
      }
    } else {
      blocks.push({ key: `q:${q.id}`, ids: [q.id] });
    }
  }

  return shuffleInPlace(blocks).flatMap((b) => b.ids);
}

/**
 * Generates per-question shuffled option ID arrays for deterministic option randomization per attempt.
 */
export function buildOptionOrderMap(
  questions: Array<{ id: string; option_ids?: string[] }>
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const q of questions) {
    const opts = Array.isArray(q.option_ids) ? q.option_ids : [];
    if (opts.length > 1) {
      map[q.id] = shuffleInPlace(opts);
    }
  }
  return map;
}

export function shuffleWithinReadingGroups<T extends { id: string; reading_group_id: string | null }>(
  questions: T[],
  shouldShuffle: (groupId: string) => boolean
): T[] {
  const groups = new Map<string, T[]>();
  for (const question of questions) {
    const id = question.reading_group_id;
    if (!id || !shouldShuffle(id)) continue;
    const group = groups.get(id) ?? [];
    group.push(question);
    groups.set(id, group);
  }
  const shuffled = new Map(
    Array.from(groups, ([id, members]) => [id, shuffleInPlace(members).values()])
  );
  return questions.map((question) => question.reading_group_id
    ? shuffled.get(question.reading_group_id)?.next().value ?? question
    : question);
}

export interface StudentResultAccessPolicy {
  student_result_permission?: StudentResultPermission | null;
  result_release_mode?: ResultReleaseMode | null;
  result_release_at?: string | null;
  prevent_answer_review?: boolean | null;
  results_released?: boolean | null;
  due_at?: string | null;
  result_visibility?: string | null;
}

export function isResultReleasedNow(
  policy: StudentResultAccessPolicy,
  now = new Date()
): boolean {
  if (policy.results_released) return true;

  const mode = policy.result_release_mode;
  if (mode === "after_deadline") return Boolean(policy.due_at && new Date(policy.due_at)<=now);
  if (mode === "immediate") return true;
  if (mode === "after_teacher_release") return false;
  if (mode === "scheduled") {
    return Boolean(policy.result_release_at && new Date(policy.result_release_at) <= now);
  }

  // Fallback for legacy assignments
  if (policy.result_visibility === "manual_release") return false;
  if (
    policy.result_visibility === "after_deadline_score_only" ||
    policy.result_visibility === "after_deadline_with_answers"
  ) {
    return Boolean(policy.due_at && new Date(policy.due_at) <= now);
  }
  return true;
}

export function resolveStudentResultAccess(
  policy: StudentResultAccessPolicy,
  now = new Date()
): {
  canViewScore: boolean;
  canViewAnswers: boolean;
  canViewExplanations: boolean;
} {
  if (!isResultReleasedNow(policy, now)) {
    return { canViewScore: false, canViewAnswers: false, canViewExplanations: false };
  }

  const perm = policy.student_result_permission;
  if (perm === "none") {
    return { canViewScore: false, canViewAnswers: false, canViewExplanations: false };
  }

  const preventReview = Boolean(policy.prevent_answer_review);
  if (perm === "score_only") {
    return { canViewScore: true, canViewAnswers: false, canViewExplanations: false };
  }
  if (perm === "score_and_answers") {
    return {
      canViewScore: true,
      canViewAnswers: !preventReview,
      canViewExplanations: false,
    };
  }
  if (perm === "score_answers_and_explanations") {
    return {
      canViewScore: true,
      canViewAnswers: !preventReview,
      canViewExplanations: !preventReview,
    };
  }

  // Legacy fallback
  const legacyWithAnswers =
    policy.result_visibility === "immediate_with_answers" ||
    policy.result_visibility === "after_deadline_with_answers";

  return {
    canViewScore: true,
    canViewAnswers: Boolean(policy.results_released || (legacyWithAnswers && !preventReview)),
    canViewExplanations: Boolean(
      policy.results_released || (legacyWithAnswers && !preventReview)
    ),
  };
}
