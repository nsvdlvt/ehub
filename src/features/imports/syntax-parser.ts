import type { EditableQuestion } from "@/components/question/question-editor-client";

export interface SyntaxLineAnnotation {
  lineNumber: number;
  kind: "question" | "option" | "answer" | "point" | "continuation" | "error" | "blank";
  message?: string;
}

export interface SyntaxParseResult {
  questions: EditableQuestion[];
  errors: string[];
  warnings: string[];
  annotations: SyntaxLineAnnotation[];
}

function makeRichDoc(text: string) {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  };
}

/**
 * Parses quick-syntax text blocks (e.g. "Câu 1: ... / A. ... / ANSWER: A / POINT: 1")
 * into EditableQuestion objects with line-level annotations and validation diagnostics.
 */
export function parseQuickSyntax(input: string): SyntaxParseResult {
  const lines = input.split(/\r?\n/);
  const errors: string[] = [];
  const warnings: string[] = [];
  const annotations: SyntaxLineAnnotation[] = [];

  interface DraftBlock {
    startLine: number;
    promptLines: string[];
    options: Array<{ label: string; text: string; lineNumber: number }>;
    answers: string[];
    points: number;
  }

  const blocks: DraftBlock[] = [];
  let current: DraftBlock | null = null;

  const questionStartRe = /^(?:câu(?:\s*hỏi)?|question|q)\s*(\d+)\s*[:.)]\s*(.*)$|^(\d+)\s*[:.)]\s+(.+)$/i;
  const optionRe = /^([A-F])\s*[.)]\s*(.+)$/i;
  const answerRe = /^(?:ANSWER|ANS|KEY|ĐÁP\s*ÁN)\s*[:=]\s*(.+)$/i;
  const pointRe = /^(?:POINT|POINTS|ĐIỂM)\s*[:=]\s*(.+)$/i;

  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const trimmed = lines[i].trim();

    if (!trimmed) {
      annotations.push({ lineNumber, kind: "blank" });
      continue;
    }

    const qMatch = trimmed.match(questionStartRe);
    if (qMatch) {
      if (current) blocks.push(current);
      const prompt = (qMatch[2] ?? qMatch[4] ?? "").trim();
      current = {
        startLine: lineNumber,
        promptLines: prompt ? [prompt] : [],
        options: [],
        answers: [],
        points: 1,
      };
      annotations.push({ lineNumber, kind: "question" });
      continue;
    }

    if (!current) {
      const msg = `Dòng ${lineNumber}: Nội dung nằm ngoài khối câu hỏi (hãy bắt đầu bằng "Câu 1: ...").`;
      errors.push(msg);
      annotations.push({ lineNumber, kind: "error", message: msg });
      continue;
    }

    const ansMatch = trimmed.match(answerRe);
    if (ansMatch) {
      const rawAns = ansMatch[1]
        .split(/[,;/\s]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-F]$/.test(s));
      if (rawAns.length === 0) {
        const msg = `Dòng ${lineNumber}: Giá trị ANSWER không hợp lệ (dùng A, B, C... hoặc A, C).`;
        errors.push(msg);
        annotations.push({ lineNumber, kind: "error", message: msg });
      } else {
        current.answers = rawAns;
        annotations.push({ lineNumber, kind: "answer" });
      }
      continue;
    }

    const ptMatch = trimmed.match(pointRe);
    if (ptMatch) {
      const parsedPt = Number(ptMatch[1].replace(",", "."));
      if (Number.isNaN(parsedPt) || parsedPt <= 0) {
        const msg = `Dòng ${lineNumber}: Điểm số phải là số dương (vd: POINT: 1).`;
        errors.push(msg);
        annotations.push({ lineNumber, kind: "error", message: msg });
      } else {
        current.points = parsedPt;
        annotations.push({ lineNumber, kind: "point" });
      }
      continue;
    }

    const optMatch = trimmed.match(optionRe);
    if (optMatch) {
      const label = optMatch[1].toUpperCase();
      const text = optMatch[2].trim();
      const dupLabel = current.options.some((o) => o.label === label);
      const dupContent = current.options.some(
        (o) => o.text.toLowerCase() === text.toLowerCase()
      );
      if (dupLabel) {
        const msg = `Dòng ${lineNumber}: Phương án ${label} bị trùng lặp trong cùng câu hỏi.`;
        errors.push(msg);
        annotations.push({ lineNumber, kind: "error", message: msg });
      } else {
        if (dupContent) {
          warnings.push(`Dòng ${lineNumber}: Nội dung phương án ${label} trùng với phương án khác.`);
        }
        current.options.push({ label, text, lineNumber });
        annotations.push({ lineNumber, kind: "option" });
      }
      continue;
    }

    // Continuation line
    if (current.options.length === 0) {
      current.promptLines.push(trimmed);
    } else {
      const last = current.options[current.options.length - 1];
      last.text = `${last.text}\n${trimmed}`;
    }
    annotations.push({ lineNumber, kind: "continuation" });
  }

  if (current) blocks.push(current);

  const questions: EditableQuestion[] = blocks.map((b, idx) => {
    const qNum = idx + 1;
    const promptText = b.promptLines.join("\n").trim();
    if (!promptText) {
      errors.push(`Câu ${qNum} (dòng ${b.startLine}): Thiếu nội dung câu hỏi.`);
    }

    const answerSet = new Set(b.answers);
    if (b.options.length > 0 && answerSet.size === 0) {
      warnings.push(`Câu ${qNum} (dòng ${b.startLine}): Chưa khai báo dòng ANSWER:.`);
    }
    for (const ans of b.answers) {
      if (!b.options.some((o) => o.label === ans)) {
        errors.push(`Câu ${qNum} (dòng ${b.startLine}): Đáp án "${ans}" không khớp với phương án nào.`);
      }
    }

    const qType: EditableQuestion["question_type"] =
      b.options.length === 0
        ? "short_answer"
        : answerSet.size > 1
          ? "multiple_choice"
          : "single_choice";

    return {
      localId:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `syntax-${qNum}-${Date.now()}`,
      question_type: qType,
      prompt_json: makeRichDoc(promptText),
      prompt_text: promptText,
      answer_key: {},
      explanation_json: null,
      points: b.points,
      difficulty: "medium",
      tags: [],
      metadata: {},
      options: b.options.map((o) => ({
        localId:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `opt-${qNum}-${o.label}-${Date.now()}`,
        label: o.label,
        content_json: makeRichDoc(o.text),
        content_text: o.text,
        match_target: "",
        is_correct: answerSet.has(o.label),
      })),
    };
  });

  return { questions, errors, warnings, annotations };
}
