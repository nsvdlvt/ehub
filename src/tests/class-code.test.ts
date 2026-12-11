import { describe, expect, it } from "vitest";
import { generateShortClassCode, isUuid } from "@/lib/classes/code";

describe("class code helpers", () => {
  it("generates a 5-character uppercase alphabetic ID like IFECW", () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateShortClassCode();
      expect(code).toMatch(/^[A-Z]{5}$/);
    }
  });

  it("correctly distinguishes UUIDs from short class IDs", () => {
    expect(isUuid("b7702822-9b38-4e55-8c01-73df270c5e65")).toBe(true);
    expect(isUuid("IFECW")).toBe(false);
    expect(isUuid("ET-2627")).toBe(false);
  });
});
