import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { ResultView, type ReviewRow } from "@/components/exam/result-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
afterEach(() => { vi.unstubAllGlobals(); });

function render(rows: ReviewRow[]) {
  vi.stubGlobal("React", React);
  return renderToStaticMarkup(React.createElement(ResultView, {
    rows, order: [], title: "Test ok", back: "/student", active: "a",
    attempts: [{ id: "a", href: "/student/results/a", number: 2 }],
    score: "0.91 / 10", badge: "Lấy điểm", elapsed: "2 phút", date: "12/12/2026",
    statusVisible: !!rows.length, keysVisible: !!rows.length,
    solutions: !!rows.length, links: [], timeline: [],
  }));
}

it("renders a score-only review without the sheet or solution switch", () => {
  const html = render([]);
  expect(html).toContain("0.91");
  expect(html).not.toContain("Phiếu bài làm");
  expect(html).not.toContain("Lời giải");
  expect(html).not.toContain("Chưa làm");
});

it("renders question targets, status filters and hides explanations initially", () => {
  const doc = {type:"doc" as const,content:[]};
  const html = render([{id:"q1",prompt:doc,text:"Example",options:[],order:[],response:"",
    keyText:"",correct:false,answered:false,points:"0",maximum:"1",video:"https://example.org/solution"}]);
  for (const label of ["question-q1","Phiếu bài làm","Đúng","Sai","Chưa làm","Lịch sử","Lời giải"])
    expect(html).toContain(label);
  expect(html).not.toContain("https://example.org/solution");
});

