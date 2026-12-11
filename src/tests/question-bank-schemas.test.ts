import { describe, expect, it } from "vitest";
import {
  calendarEventSchema,
  questionBankItemSchema,
  questionFolderSchema,
} from "@/lib/validations/schemas";

describe("Question Bank & Calendar validation schemas", () => {
  it("validates a complete question bank item", () => {
    const res = questionBankItemSchema.safeParse({
      question_type: "single_choice",
      prompt_json: { type: "doc", content: [{ type: "paragraph" }] },
      prompt_text: "What is 2 + 2?",
      points: 2,
      difficulty: "easy",
      tags: ["arithmetic"],
      options_json: [
        {
          label: "A",
          content_json: { type: "doc" },
          content_text: "4",
          is_correct: true,
          order_index: 0,
        },
      ],
    });
    expect(res.success).toBe(true);
  });

  it("rejects empty question prompt", () => {
    const res = questionBankItemSchema.safeParse({
      question_type: "essay",
      prompt_json: { type: "doc" },
      prompt_text: "   ",
    });
    expect(res.success).toBe(false);
  });

  it("validates folder and calendar event schemas", () => {
    expect(
      questionFolderSchema.safeParse({ name: "Algebra Unit 1", color: "#4f46e5" }).success
    ).toBe(true);

    expect(
      calendarEventSchema.safeParse({
        title: "Midterm Review",
        eventType: "class_session",
        startsAt: "2026-12-10T09:00:00.000Z",
      }).success
    ).toBe(true);
  });
});
