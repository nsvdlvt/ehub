import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import StudentResultDetailPage from "@/app/(workspace)/student/results/[attemptId]/page";
import { CompletedResult } from "@/components/exam/completed-result";
import { isInteractiveMode } from "@/features/grading/interactive-mode";

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/lib/permissions/rbac", () => ({
  requireStudentUser: async () => ({ id: "student", schoolId: "school" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => ({
    rpc: vi.fn().mockResolvedValue({ data: {objective:true,questions:[],events:[]} }),
    from: () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: load,
    }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => { throw new Error("No service key"); },
}));
afterEach(() => { vi.unstubAllGlobals(); });
it.each(["interactive_import", "interactive_manual", "interactive"])(
  "opens the full result workspace for a graded %s attempt",
  async (assignment_mode) => {
    vi.stubGlobal("React", React);
    load.mockResolvedValueOnce({ data: {
      status: "graded", attempt_number: 2, exam_version_id: "version",
      assignment: { assignment_mode, result_release_mode: "immediate",
        student_result_permission: "score_answers_and_explanations" },
    } });
    const page = await StudentResultDetailPage({ params: Promise.resolve({ attemptId: "second" }) });
    expect(page.type).toBe(CompletedResult);
    expect(page.props).toMatchObject({ id: "second", teacher: false });
  },
);
it.each(["mixed", "original_document"])( "keeps %s submissions separate", mode => {
  expect(isInteractiveMode(mode)).toBe(false);
});
