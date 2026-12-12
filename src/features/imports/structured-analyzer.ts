import { summarizeExtractionValidation } from "@/features/imports/extraction-validation";
import type { PassageType, RichTextDoc } from "@/types/database";
import type {
  DocumentImageAsset,
  DocumentOutlineNode,
  DocumentRunStyle,
  ExtractionTemplateConfig,
  ImportSettingsInput,
  NormalizedDocumentBlock,
  ParsedReadingGroup,
  ParsedStructuredOption,
  ParsedStructuredQuestion,
  QuestionStatementItem,
  StructuredExtractionOutput,
  UnclassifiedContentBlock,
  UnmatchedOptionSet,
} from "@/features/imports/document-types";

function uid(prefix: string): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildRichTextFromBlocks(blocks: NormalizedDocumentBlock[], preserveLists = false): {
  doc: RichTextDoc;
  text: string;
  images: DocumentImageAsset[];
} {
  const content: Array<Record<string, unknown>> = [];
  const textParts: string[] = [];
  const images: DocumentImageAsset[] = [];

  let listId: string | undefined;
  let listItems: Array<Record<string, unknown>> = [];
  for (const b of blocks) {
    if (!b.isListItem || b.kind === "table") listId = undefined;
    if (b.kind === "table" && b.tableRows && b.tableRows.length > 0) {
      content.push({
        type: "table",
        content: b.tableRows.map((row, rIdx) => ({
          type: "tableRow",
          content: row.map((cell) => ({
            type: rIdx === 0 ? "tableHeader" : "tableCell",
            content: [
              {
                type: "paragraph",
                content: cell ? [{ type: "text", text: cell }] : [],
              },
            ],
          })),
        })),
      });
      textParts.push(b.tableRows.map((r) => r.join(" | ")).join("\n"));
      for (const img of b.images) {
        images.push(img);
        content.push({ type: "image", attrs: { src: img.dataUrl, alt: img.fileName } });
      }
      continue;
    }

    const pInline: Array<Record<string, unknown>> = [];
    if (b.runs.length > 0) {
      for (const r of b.runs) {
        if (!r.text) continue;
        const marks: Array<{ type: string }> = [];
        if (r.bold) marks.push({ type: "bold" });
        if (r.italic) marks.push({ type: "italic" });
        if (r.underline) marks.push({ type: "underline" });
        if (r.superscript) marks.push({ type: "superscript" });
        if (r.subscript) marks.push({ type: "subscript" });
        pInline.push(
          marks.length > 0
            ? { type: "text", text: r.text, marks }
            : { type: "text", text: r.text }
        );
      }
    } else if (b.rawText) {
      pInline.push({ type: "text", text: b.rawText });
    }

    if (pInline.length > 0) {
      const paragraph = { type: "paragraph", content: pInline };
      if (preserveLists && b.isListItem) {
        const id = b.listId ?? "";
        if (listId !== id) {
          listId = id;
          listItems = [];
          content.push({ type: b.listType ?? "bulletList", content: listItems });
        }
        listItems.push({ type: "listItem", content: [paragraph] });
      } else {
        content.push(paragraph);
      }
      textParts.push(b.rawText);
    }

    for (const img of b.images) {
      images.push(img);
      content.push({
        type: "image",
        attrs: { src: img.dataUrl, alt: img.fileName },
      });
    }
  }

  return {
    doc: {
      type: "doc",
      content: content.length > 0 ? content : [{ type: "paragraph", content: [] }],
    },
    text: textParts.join("\n").trim(),
    images,
  };
}

function makeSimpleDoc(text: string): RichTextDoc {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  return {
    type: "doc",
    content:
      lines.length > 0
        ? lines.map((line) => ({
            type: "paragraph",
            content: [{ type: "text", text: line }],
          }))
        : [{ type: "paragraph", content: [] }],
  };
}

function sliceRuns(runs: DocumentRunStyle[], start: number, end = Infinity): DocumentRunStyle[] {
  let offset = 0;
  return runs.flatMap((run) => {
    const from = Math.max(0, start - offset);
    const to = Math.min(run.text.length, end - offset);
    offset += run.text.length;
    return to > from ? [{ ...run, text: run.text.slice(from, to) }] : [];
  });
}

function sourceRuns(
  block: NormalizedDocumentBlock,
  start: number,
  end?: number
): DocumentRunStyle[] {
  return sliceRuns(block.runs, block.rawText.length - block.rawText.trimStart().length + start,
    end === undefined ? undefined : block.rawText.length - block.rawText.trimStart().length + end);
}

function configuredColor(value: string | undefined, fallback: RegExp): RegExp {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "blue") return BLUE;
  if (normalized === "yellow") return YELLOW;
  return value?.trim()
    ? new RegExp(`^#?${escapeRegExp(value.trim().replace(/^#/, ""))}$`, "i")
    : fallback;
}

function optionContentRuns(runs: DocumentRunStyle[], label: string, text: string): DocumentRunStyle[] {
  const raw = runs.map((run) => run.text).join("");
  const prefix = raw.match(new RegExp(`^\\s*\\*?\\s*${label}\\s*[.)]\\s*`, "i"))?.[0] ?? "";
  const content = raw.slice(prefix.length);
  if (content.trim() !== text) return [{ text }];
  const offset = prefix.length + content.length - content.trimStart().length;
  return sliceRuns(runs, offset, offset + text.length);
}

const YELLOW = /^(?:yellow|#?(?:ffff00|fff2cc|ffe699))$/i;
const BLUE = /^(?:blue|cyan|darkBlue|darkCyan|#?(?:0000ff|00ffff|000080|0070c0|00b0f0|add8e6|4472c4|5b9bd5|d9eaf7))$/i;

function colorMatches(run: DocumentRunStyle, colors: RegExp, source?: "background" | "font"): boolean {
  return source === "font"
    ? colors.test(run.colorHex ?? "")
    : colors.test(run.highlight ?? run.shading ?? "");
}

// Patterns
const PAGE_NOISE_RE = /^(?:page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|trang\s*\d+(?:\s*(?:\/|trên)\s*\d+)?|[-–—]\s*\d+\s*[-–—])$/i;
const SECTION_DIVIDER_RE = /^(?:part|section|phần|module|topic)\s+(?:[ivxlcdm]+|[a-z]|\d+)(?=$|[^\p{L}\p{N}])/iu;
const STATEMENT_LINE_RE = /^\s*([a-h])\s*[.)]\s+(.+)$/;
const ORDERING_SEQUENCE_RE = /^[a-h](?:\s*[-–—→>,]\s*[a-h]){2,}$/i;

const SHARED_CONTENT_HEADING_RE = /^(?:shared content|reading group)(?:\s+\d+)?\s*[:.]?$/i;

const READING_CUE_RE =
  /^(?:(?:part|section|exercise|task|bài|phần|questions?|câu)?\s*(?:[ivx0-9]+\s*(?:[-–—.]\s*\d+)?|[a-d])?\s*[.:)]?\s*)?(?:read\s+the\s+(?:following\s+)?(?:passage|text|article|advertisement|notice|email|story|extract|leaflet|announcement)|complete\s+the\s+(?:following\s+)?(?:passage|text)|listen\s+to\s+the\s+(?:following\s+)?(?:recording|conversation|talk|audio|dialogue)|cloze\s*test|reading\s*(?:passage|comprehension)?\s*\d*|đọc\s*(?:kỹ\s*)?(?:đoạn\s*văn|bài\s*đọc)|nghe\s*(?:đoạn|bài)|điền\s*(?:từ\s*)?vào\s*đoạn\s*văn|mark\s+the\s+letter\s+[A-D].*?(?:numbered\s+blanks|passage|text))/i;

const QUESTION_START_RE =
  /^(?:câu(?:\s*hỏi)?|question)\s*(\d+)\s*(?:[.):\-–—]\s*(.*)|\s+(.+))?$|^q\.?\s*(\d+)\s*[.):\-]?\s*(.*)$|^(\d+)[.):]\s*(.*)$/i;

const QUESTION_RANGE_RE = /(?:questions?|blanks?|câu)\s*(?:from\s*)?(\d+)\s*(?:to|[-–—])\s*(\d+)/i;

const ANSWER_SECTION_RE =
  /^(?:bảng\s*đáp\s*án|đáp\s*án(?:\s*(?:trắc\s*nghiệm|tham\s*khảo))?|answer\s*key|key)\b[:.\s]*$/i;

const SOLUTION_SECTION_RE =
  /^(?:hướng\s*dẫn\s*giải(?:\s*chi\s*tiết)?|lời\s*giải(?:\s*chi\s*tiết)?|detailed\s*solutions?|solutions?\s*(?:&|and)?\s*explanations?)\b[:.\s]*$/i;

const VOCAB_SECTION_RE =
  /^(?:vocabulary(?:\s*notes?)?|new\s*words|word\s*list|glossary|từ\s*vựng(?:\s*mới)?|chú\s*thích\s*từ(?:\s*vựng)?)\s*[:.]?\s*(.*)$/i;

const TRANSLATION_SECTION_RE =
  /^(?:vietnamese\s*translation|translation|dịch(?:\s*nghĩa)?|bài\s*dịch|bản\s*dịch|tạm\s*dịch)\s*[:.]?\s*(.*)$/i;

const TEACHER_NOTE_RE =
  /^(?:teacher(?:'s)?\s*notes?|lưu\s*ý\s*(?:của\s*)?giáo\s*viên|ghi\s*chú\s*nội\s*bộ)\s*[:.]?\s*(.*)$/i;

const INLINE_ANSWER_RE =
  /^(?:answer|ans|key|đáp\s*án(?:\s*đúng)?)\s*[:=\-]\s*([A-Fa-f](?:\s*[,;/]\s*[A-Fa-f])*)$/i;

const INLINE_EXPLANATION_RE =
  /^(?:lời\s*giải|giải\s*thích|hướng\s*dẫn\s*giải|giải|explanation|solution|đáp\s*án\s*và\s*lời\s*giải)\s*[:.]\s*(.*)$/i;

const INLINE_OPTION_WIDE_RE = /(?:^|(?:\s{2,}|\t))(\*?)\s*([A-F])[.)]\s+/g;
const COMPACT_OPTION_MARKER_RE = /(?:^|\s)(\*?)\s*([A-F])[.)]\s+/g;

interface ParsedChoiceToken {
  start: number;
  end: number;
  label: string;
  content: string;
  starred: boolean;
}

function splitInlineChoices(text: string): ParsedChoiceToken[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Compact sequential choices like "A. downtown B. downfall C. downgrade D. downside"
  if (/^\*?\s*[A-F]\s*[.)]\s+/.test(trimmed)) {
    const compactMatches = Array.from(trimmed.matchAll(COMPACT_OPTION_MARKER_RE));
    const filtered: RegExpMatchArray[] = [];
    for (const m of compactMatches) {
      const label = m[2];
      if (filtered.length === 0) {
        filtered.push(m);
      } else {
        const prevCode = filtered[filtered.length - 1][2].charCodeAt(0);
        if (label.charCodeAt(0) === prevCode + 1) {
          filtered.push(m);
        }
      }
    }
    if (filtered.length >= 2 && (filtered[0].index ?? 0) <= 3) {
      return filtered.map((m, i) => {
        const start = (m.index ?? 0) + m[0].length;
        const end = i + 1 < filtered.length ? (filtered[i + 1].index ?? trimmed.length) : trimmed.length;
        return {
          start: (m.index ?? 0) + m[0].indexOf(m[1] + m[2]),
          end,
          starred: m[1] === "*",
          label: m[2].toUpperCase(),
          content: trimmed.slice(start, end).trim(),
        };
      });
    }
  }

  // Wide separators permit nonsequential labels.
  const wideMatches = Array.from(trimmed.matchAll(INLINE_OPTION_WIDE_RE));
  if (wideMatches.length >= 2) {
    return wideMatches.map((m, i) => {
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < wideMatches.length ? (wideMatches[i + 1].index ?? trimmed.length) : trimmed.length;
      return {
        start: (m.index ?? 0) + m[0].indexOf(m[1] + m[2]),
        end,
        starred: m[1] === "*",
        label: m[2].toUpperCase(),
        content: trimmed.slice(start, end).trim(),
      };
    });
  }

  // Single option line (e.g. "A. downtown" or "a) downtown" — exclude lowercase "a." which is commonly an ordering statement unless clearly "a)")
  const singleMatch = trimmed.match(/^(\*?)\s*([A-F])\s*[.)]\s+(.+)$/) ??
    trimmed.match(/^(\*?)\s*([a-f])\s*\)\s+(.+)$/);
  if (singleMatch) {
    return [
      {
        start: 0,
        end: trimmed.length,
        starred: singleMatch[1] === "*",
        label: singleMatch[2].toUpperCase(),
        content: singleMatch[3].trim(),
      },
    ];
  }

  return [];
}

function splitPromptAndLeadingOptions(restText: string): {
  promptPart: string;
  inlineOptions: ParsedChoiceToken[];
  optionOffset?: number;
} {
  const trimmed = restText.trim();
  if (!trimmed) return { promptPart: "", inlineOptions: [] };

  // Directly begins with option list (e.g., "63. A. informational B. informed C. information D. informative")
  if (/^\*?\s*[A-Fa-f]\s*[.)]\s+/.test(trimmed)) {
    const choices = splitInlineChoices(trimmed);
    if (choices.length >= 1) {
      return { promptPart: "", inlineOptions: choices };
    }
  }

  // Inline options after prompt text (e.g., "Choose best word: A. opt1 B. opt2 C. opt3 D. opt4")
  const firstOpt = trimmed.search(/(?:\s+|\t)\*?\s*A\s*[.)]\s+[\s\S]*\s\*?\s*B\s*[.)]\s+/);
  if (firstOpt > 0) {
    const promptPart = trimmed.slice(0, firstOpt).trim();
    const optTail = trimmed.slice(firstOpt).trim();
    const choices = splitInlineChoices(optTail);
    if (choices.length >= 2) {
      return { promptPart, inlineOptions: choices, optionOffset: firstOpt + trimmed.slice(firstOpt).search(/\S/) };
    }
  }

  return { promptPart: trimmed, inlineOptions: [] };
}

function classifyPassageType(instructions: string, bodyText: string): PassageType {
  const combined = `${instructions} ${bodyText}`.toLowerCase();
  if (
    /cloze|complete\s+the|numbered\s+blanks|điền\s*(?:từ\s*)?vào\s*đoạn|\(\s*\d+\s*\)\s*_{2,}|\[\s*\d+\s*\]\s*_{2,}|__\s*\d+\s*__/.test(
      combined
    )
  ) {
    return "cloze";
  }
  if (/matching\s*headings|which\s*paragraph|information\s*matching/.test(combined)) {
    return "matching_headings";
  }
  if (/advertisement|notice|email|announcement|flyer|poster|quảng cáo|thông báo/.test(combined)) {
    return "advertisement";
  }
  if (/text\s*a[\s\S]*text\s*b|passage\s*1[\s\S]*passage\s*2|email\s*1[\s\S]*email\s*2/i.test(combined)) {
    return "multi_text";
  }
  return "comprehension";
}

interface EmbeddedBlankInfo {
  number: number;
  blankReference: string;
}

function extractEmbeddedBlanks(
  passageText: string,
  instructions: string,
  customPatterns: RegExp[] = []
): EmbeddedBlankInfo[] {
  const found = new Map<number, EmbeddedBlankInfo>();
  const hasBlankCue =
    /cloze|complete|blanks|điền\s*từ|gap/i.test(instructions) ||
    QUESTION_RANGE_RE.test(instructions);

  // Explicit blank patterns: "(63) ____", "(63) ...", "[63] ____", "___(63)___", "Blank 63", "__63__"
  const explicitBlankRe =
    /(?:(?:_{2,}\s*)?\(\s*(\d+)\s*\)\s*(?:_{2,}|\.{2,}|\u2026+|\[blank\])?|\[\s*(\d+)\s*\]\s*(?:_{2,}|\.{2,}|\u2026+|\[blank\])?|\bblank\s*(\d+)\b|_{2,}\s*(\d+)\s*_{2,})/gi;

  const candidates: Array<{ num: number; explicitDash: boolean }> = [];
  for (const m of passageText.matchAll(explicitBlankRe)) {
    const rawNum = m[1] ?? m[2] ?? m[3] ?? m[4];
    const num = Number(rawNum);
    if (!Number.isFinite(num) || num <= 0) continue;
    const matchStr = m[0];
    const explicitDash =
      /_|\.\.|\u2026|blank/i.test(matchStr) || matchStr.startsWith("[");
    candidates.push({
      num,
      explicitDash,
    });
  }

  for (const pattern of customPatterns) {
    for (const match of passageText.matchAll(pattern)) {
      const num = Number(match[1]);
      if (Number.isSafeInteger(num) && num > 0) candidates.push({ num, explicitDash: true });
    }
  }

  // Keep candidates that have explicit dashes/brackets/blank cues, OR form a sequential numbered cluster (>=2 consecutive ints)
  const explicitNums = candidates.filter((c) => c.explicitDash || hasBlankCue);
  const validCandidates =
    explicitNums.length >= 1
      ? explicitNums
      : candidates.filter((c, _, arr) =>
          arr.some((other) => Math.abs(other.num - c.num) === 1)
        );

  for (const c of validCandidates) {
    if (found.has(c.num)) continue;
    found.set(c.num, {
      number: c.num,
      blankReference: `(${c.num})`,
    });
  }

  return Array.from(found.values());
}

function isLikelyPassageTitle(block: NormalizedDocumentBlock): boolean {
  const t = block.rawText.trim();
  if (!t || t.length > 90) return false;
  if (READING_CUE_RE.test(t) || QUESTION_START_RE.test(t)) return false;
  if (splitInlineChoices(t).length > 0) return false;
  if (/\(\s*\d+\s*\)\s*_{2,}/.test(t)) return false;

  const letters = t.replace(/[^A-Za-zÀ-ỹ]/g, "");
  if (letters.length < 3) return false;
  const upperLetters = letters.replace(/[^A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/g, "");
  const isMostlyUpper = upperLetters.length / letters.length >= 0.75;

  const totalRunChars = block.runs.reduce((s, r) => s + r.text.trim().length, 0);
  const boldRunChars = block.runs.reduce(
    (s, r) => (r.bold ? s + r.text.trim().length : s),
    0
  );
  const isAllBoldShort = totalRunChars > 0 && boldRunChars / totalRunChars >= 0.8 && !t.endsWith(".");

  return isMostlyUpper || isAllBoldShort;
}

interface ParsedOptionEntry {
  label: string;
  originalLabel?: string;
  contentText: string;
  starred: boolean;
  runs: DocumentRunStyle[];
  rawBlock: NormalizedDocumentBlock;
}

interface ExtractedOptionTableSet {
  numberHint: number | null;
  entries: ParsedOptionEntry[];
  sourcePage: number | null;
  rawText: string;
}

function tryExtractOptionSetsFromTable(
  block: NormalizedDocumentBlock
): ExtractedOptionTableSet[] | null {
  if (block.kind !== "table" || !block.tableRows || block.tableRows.length === 0) {
    return null;
  }

  const styledRows = block.tableStyledRows;
  const rowTexts = block.tableRows;
  let optionCellCount = 0;
  let totalNonEmptyCells = 0;

  for (const row of rowTexts) {
    for (const cell of row) {
      const c = cell.trim();
      if (!c) continue;
      totalNonEmptyCells += 1;
      if (
        /^(?:(?:câu|question|q|blank)?\s*\d+\s*[.):\-]?\s*)?\*?\s*[A-Fa-f]\s*[.)]\s+/i.test(
          c
        )
      ) {
        optionCellCount += 1;
      }
    }
  }

  if (totalNonEmptyCells === 0 || optionCellCount / totalNonEmptyCells < 0.45) {
    return null;
  }

  const results: ExtractedOptionTableSet[] = [];
  let pendingGridSet: ExtractedOptionTableSet | null = null;

  const pushEntryToPending = (
    numHint: number | null,
    entry: ParsedOptionEntry
  ) => {
    if (
      numHint !== null &&
      pendingGridSet &&
      pendingGridSet.numberHint !== null &&
      pendingGridSet.numberHint !== numHint
    ) {
      results.push(pendingGridSet);
      pendingGridSet = null;
    }
    if (
      entry.label === "A" &&
      pendingGridSet &&
      pendingGridSet.entries.some((e) => e.label === "A")
    ) {
      results.push(pendingGridSet);
      pendingGridSet = null;
    }
    if (!pendingGridSet) {
      pendingGridSet = {
        numberHint: numHint,
        entries: [],
        sourcePage: block.pageNumber,
        rawText: entry.contentText,
      };
    } else {
      if (pendingGridSet.numberHint === null && numHint !== null) {
        pendingGridSet.numberHint = numHint;
      }
      pendingGridSet.rawText = `${pendingGridSet.rawText} ${entry.contentText}`.trim();
    }
    pendingGridSet.entries.push(entry);
  };

  for (let rIdx = 0; rIdx < rowTexts.length; rIdx += 1) {
    const row = rowTexts[rIdx];
    const styledRow = styledRows?.[rIdx];
    let rowNumHint: number | null = null;

    // Check if cell 0 is just a question/blank number like "63" or "63." or "Question 63"
    const firstCell = row[0]?.trim() ?? "";
    const firstNumMatch = firstCell.match(
      /^(?:(?:câu|question|q|blank)\s*)?(\d+)\s*[.):]?$/i
    );
    const startCellIdx = firstNumMatch ? 1 : 0;
    if (firstNumMatch) {
      rowNumHint = Number(firstNumMatch[1]);
    }

    const rowEntries: ParsedOptionEntry[] = [];
    for (let cIdx = startCellIdx; cIdx < row.length; cIdx += 1) {
      const cellText = row[cIdx]?.trim() ?? "";
      if (!cellText) continue;
      const sourceCell = styledRow?.[cIdx];
      const cellLeadingSpace = sourceCell ? sourceCell.text.length - sourceCell.text.trimStart().length : 0;
      const cellRuns = sourceCell ? sliceRuns(sourceCell.runs, cellLeadingSpace) : [{ text: cellText }];

      // Support compact inline inside one cell, e.g. "63. A. foo B. bar C. baz D. qux"
      const cellQMatch = cellText.match(
        /^(?:câu|question|q|blank)?\s*(\d+)\s*[.):\-]\s+([\s\S]+)$/i
      );
      let cellNumHint = rowNumHint;
      let cleanCellText = cellText;
      if (cellQMatch && /^\*?\s*[A-Fa-f]\s*[.)]\s+/i.test(cellQMatch[2].trim())) {
        cellNumHint = Number(cellQMatch[1]);
        cleanCellText = cellQMatch[2].trim();
      }

      const inlineFromCell = splitInlineChoices(cleanCellText);
      if (inlineFromCell.length > 1) {
        // Multi-column cell holds complete option set (e.g. col 1 = q63, col 2 = q67)
        if (pendingGridSet) {
          results.push(pendingGridSet);
          pendingGridSet = null;
        }
        results.push({
          numberHint: cellNumHint,
          entries: inlineFromCell.map((ch) => ({
            label: ch.label,
            originalLabel: cellNumHint === null ? undefined : (cellQMatch ? cellText.slice(0, -cleanCellText.length).trim().replace(/[:.)-]$/, "") : firstCell),
            contentText: ch.content,
            starred: ch.starred,
            runs: sliceRuns(cellRuns, cellText.length - cleanCellText.length + ch.start, cellText.length - cleanCellText.length + ch.end),
            rawBlock: block,
          })),
          sourcePage: block.pageNumber,
          rawText: cellText,
        });
      } else if (inlineFromCell.length === 1) {
        const entry: ParsedOptionEntry = {
          label: inlineFromCell[0].label,
          originalLabel: rowNumHint === null ? undefined : firstCell,
          contentText: inlineFromCell[0].content,
          starred: inlineFromCell[0].starred,
          runs: cellRuns,
          rawBlock: block,
        };
        if (firstNumMatch) {
          rowEntries.push(entry);
        } else {
          pushEntryToPending(cellNumHint, entry);
        }
      }
    }

    if (rowEntries.length > 0) {
      if (pendingGridSet) {
        results.push(pendingGridSet);
        pendingGridSet = null;
      }
      results.push({
        numberHint: rowNumHint,
        entries: rowEntries,
        sourcePage: block.pageNumber,
        rawText: row.join(" | "),
      });
    }
  }

  if (pendingGridSet) {
    results.push(pendingGridSet);
  }

  return results.length > 0 ? results : null;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileTemplateMatchers(config?: ExtractionTemplateConfig | null) {
  if (!config) {
    return {
      questionRes: [] as RegExp[],
      sectionRes: [] as RegExp[],
      passageRes: [] as RegExp[],
    };
  }
  const questionRes = (config.questionHeadingPatterns ?? [])
    .map((p) => p.trim())
    .filter(Boolean)
    .map((pattern) => {
      const escaped = escapeRegExp(pattern).replace(/\\\{n\\\}/gi, "(\\d+)");
      return new RegExp(`^${escaped}\\s*(.*)$`, "i");
    });
  const sectionRes = (config.sectionMarkers ?? [])
    .map((p) => p.trim())
    .filter(Boolean)
    .map((marker) => new RegExp(`^${escapeRegExp(marker)}\\b`, "i"));
  const passageRes = (config.passageHints ?? [])
    .map((p) => p.trim())
    .filter(Boolean)
    .map((hint) => new RegExp(escapeRegExp(hint), "i"));
  return { questionRes, sectionRes, passageRes };
}

function hasReadingContextEvidence(
  mainBlocks: NormalizedDocumentBlock[],
  startIdx: number
): boolean {
  const first = mainBlocks[startIdx]?.rawText ?? "";
  if (
    /\(\s*\d+\s*\)\s*_{2,}|\[\s*\d+\s*\]\s*_{2,}|\[\s*(?:I|II|III|IV|V)\s*\]/.test(
      first
    )
  ) {
    return true;
  }
  // Look ahead up to 10 blocks for multiple questions, detached option sets, or passage references
  let followingQuestions = 0;
  let hasPassageRef = false;
  for (let i = startIdx + 1; i < Math.min(mainBlocks.length, startIdx + 12); i += 1) {
    const t = mainBlocks[i].rawText.trim();
    if (!t) continue;
    if (SECTION_DIVIDER_RE.test(t) || READING_CUE_RE.test(t)) break;
    if (
      /according\s+to\s+the\s+(?:passage|text|article)|the\s+(?:passage|author|writer)|paragraph\s+\d+|chỗ\s*trống|đoạn\s*văn/i.test(
        t
      )
    ) {
      hasPassageRef = true;
    }
    if (QUESTION_START_RE.test(t)) {
      followingQuestions += 1;
    }
  }
  return hasPassageRef || followingQuestions >= 2;
}

function extractParagraphReference(text: string): string | null {
  const m = text.match(/\b(?:paragraph|para|đoạn)\s*([A-E]|\d+)\b/i);
  if (m) return `Đoạn ${m[1].toUpperCase()}`;
  const marker = text.match(/\[\s*(I{1,3}|IV|V)\s*\]/);
  if (marker) return `[${marker[1]}]`;
  return null;
}

function extractInlineStatements(text: string): QuestionStatementItem[] {
  // Detect multiple statements on one line or single statement line: "a. ... b. ..."
  const trimmed = text.trim();
  const single = trimmed.match(STATEMENT_LINE_RE);
  if (!single) return [];

  const multiRe = /(?:^|\s)([a-h])\s*[.)]\s+/g;
  const matches = Array.from(trimmed.matchAll(multiRe));
  // Ensure sequential lowercase labels starting at 'a' or continuing sequentially
  if (matches.length >= 2) {
    const items: QuestionStatementItem[] = [];
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i];
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? trimmed.length) : trimmed.length;
      items.push({ label: m[1].toLowerCase(), text: trimmed.slice(start, end).trim() });
    }
    return items;
  }

  return [{ label: single[1].toLowerCase(), text: single[2].trim() }];
}

export function analyzeStructuredDocument(
  rawBlocks: NormalizedDocumentBlock[],
  settings: ImportSettingsInput,
  templateContext?: {
    id: string;
    name: string;
    configuration: ExtractionTemplateConfig;
  } | null
): StructuredExtractionOutput {
  const blocks = rawBlocks
    .map((block, index) => ({ ...block, blockIndex: block.blockIndex ?? index }))
    .filter((b) => b.rawText.trim().length > 0 || b.images.length > 0)
    .filter((b) => b.images.length > 0 || !PAGE_NOISE_RE.test(b.rawText.trim()));
  const warnings: string[] = [];
  const formatting = templateContext?.configuration.formattingHints;
  const answerPattern = configuredColor(formatting?.answerColor, BLUE);
  const explanationPattern = configuredColor(formatting?.explanationColor, YELLOW);
  const hasExplanationColor = (block: NormalizedDocumentBlock) =>
    formatting?.explanationHighlightEnabled !== false &&
    [...block.runs, ...(block.tableStyledRows?.flatMap((row) => row.flatMap((cell) => cell.runs)) ?? [])]
      .some((run) => run.text.trim() && colorMatches(run, explanationPattern, formatting?.explanationColorSource));
  const blankPatterns = (templateContext?.configuration.numberedBlankPatterns ?? [])
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern.split("{n}").length === 2 && pattern.length > 3)
    .map((pattern) => new RegExp(escapeRegExp(pattern).replace(/\\\{n\\\}/u, "(\\d+)"), "giu"));
  const templateMatchers = compileTemplateMatchers(templateContext?.configuration);
  let templateMatchHits = 0;

  // Stage 1: Partition main body, trailing answer keys, trailing solutions, and supplementary sections
  const mainBlocks: NormalizedDocumentBlock[] = [];
  const answerKeyBlocks: NormalizedDocumentBlock[] = [];
  const solutionBlocks: NormalizedDocumentBlock[] = [];
  const supplementaryNotes = {
    vocabularyNotes: [] as string[],
    translations: [] as string[],
    teacherNotes: [] as string[],
  };

  let section: "main" | "answers" | "solutions" = "main";

  for (const b of blocks) {
    const t = b.rawText.trim();
    if (SOLUTION_SECTION_RE.test(t)) {
      section = "solutions";
      continue;
    }
    if (ANSWER_SECTION_RE.test(t)) {
      section = "answers";
      continue;
    }
    if (section === "answers") answerKeyBlocks.push(b);
    else if (section === "solutions") solutionBlocks.push(b);
    else mainBlocks.push(b);
  }

  // Parse trailing Answer Key Table (supports "Câu 63 - B", "63. B  64. A", tables, etc.)
  // Existing custom templates retain their authored key conventions.
  const allowExplicitKeys = Boolean(templateContext);
  const trailingAnswers = new Map<number, string[]>();
  if (settings.extractAnswerKeys) {
    const keyPairRe =
      /(?:câu|question|q|blank)?\s*(\d+)\s*[.):\-–—]?\s*([A-F](?:\s*[,;/]\s*[A-F])*)(?=\s|$|[,;|])/gi;
    for (const ab of answerKeyBlocks) {
      for (const m of ab.rawText.matchAll(keyPairRe)) {
        const num = Number(m[1]);
        const letters = m[2]
          .split(/[,;/\s]+/)
          .map((x) => x.trim().toUpperCase())
          .filter((x) => /^[A-F]$/.test(x));
        if (num > 0 && letters.length > 0) {
          trailingAnswers.set(num, letters);
        }
      }
    }
  }

  // Parse trailing Solutions section linked to original question numbers (63..70 or 1..N)
  const trailingSolutions = new Map<number, NormalizedDocumentBlock[]>();
  if (settings.extractExplanations) {
    let solNum: number | null = null;
    for (const sb of solutionBlocks) {
      const m = sb.rawText.trim().match(QUESTION_START_RE);
      if (m) {
        solNum = Number(m[1] ?? m[4] ?? m[6]);
        const rest = (m[2] ?? m[3] ?? m[5] ?? m[7] ?? "").trim();
        const existing = trailingSolutions.get(solNum) ?? [];
        if (rest) {
          existing.push({ ...sb, rawText: rest, runs: [{ text: rest }] });
        }
        trailingSolutions.set(solNum, existing);
      } else if (solNum !== null) {
        const existing = trailingSolutions.get(solNum) ?? [];
        existing.push(sb);
        trailingSolutions.set(solNum, existing);
      }
    }
  }

  // Stage 2: Extract Reading Groups, Explicit Questions, and Detached Option Sets
  interface ReadingGroupContext {
    group: ParsedReadingGroup;
    outline?: DocumentOutlineNode;
    passageBlocks: NormalizedDocumentBlock[];
    embeddedBlanks: EmbeddedBlankInfo[];
    detachedOptionSets: Array<{
      id: string;
      numberHint: number | null;
      entries: ParsedOptionEntry[];
      sourcePage: number | null;
      rawText: string;
    }>;
  }

  interface QuestionBuilder {
    tempId: string;
    questionNumber?: number;
    originalQuestionNumber?: number | null;
    originalLabel: string;
    sectionId: number;
    blankReference?: string | null;
    readingGroupTempId: string | null;
    promptBlocks: NormalizedDocumentBlock[];
    statements: QuestionStatementItem[];
    optionBlocks: Array<{
      label: string;
      block: NormalizedDocumentBlock;
      contentText: string;
      starred: boolean;
      runs: DocumentRunStyle[];
      answerMarkRunLimit?: number;
    }>;
    inlineAnswerLabels: string[];
    explanationBlocks: NormalizedDocumentBlock[];
    explanationSource: string | null;
    explanationConfidence: "high" | "medium" | "low" | null;
    inExplanation: boolean;
    sourcePage: number | null;
    blockStart: number;
    blockEnd: number;
    rawLines: string[];
    extraWarnings: string[];
  }

  const groupContexts: ReadingGroupContext[] = [];
  const questionBuilders: QuestionBuilder[] = [];
  const unclassifiedBlocks: UnclassifiedContentBlock[] = [];
  const documentOutline: DocumentOutlineNode[] = [];

  let activeRgCtx: ReadingGroupContext | null = null;
  let collectingPassage = false;
  let currentQ: QuestionBuilder | null = null;
  let activeDetachedSet: {
    id: string;
    numberHint: number | null;
    entries: ParsedOptionEntry[];
    sourcePage: number | null;
    rawText: string;
  } | null = null;

  const flushDetachedSet = () => {
    if (!activeDetachedSet) return;
    if (activeRgCtx) {
      activeRgCtx.detachedOptionSets.push(activeDetachedSet);
    }
    activeDetachedSet = null;
  };

  const finalizePassage = () => {
    if (!collectingPassage || !activeRgCtx) return;
    collectingPassage = false;

    const pBlocks = [...activeRgCtx.passageBlocks];
    // Extract passage title cleanly if first block is an explicit title like "TWITTER IN THE CITY"
    if (pBlocks.length >= 2 && isLikelyPassageTitle(pBlocks[0])) {
      activeRgCtx.group.title = pBlocks[0].rawText.trim();
      pBlocks.shift();
    }

    const built = buildRichTextFromBlocks(pBlocks);
    activeRgCtx.group.passageContent = built.doc;
    activeRgCtx.group.passageText = built.text;
    activeRgCtx.group.passageMedia = built.images;
    const lastPassageBlock = activeRgCtx.passageBlocks.at(-1);
    if (lastPassageBlock) {
      activeRgCtx.group.sourcePageEnd = lastPassageBlock.pageNumber;
      const outline = activeRgCtx.outline;
      if (outline) outline.blockEnd = lastPassageBlock.blockIndex ?? outline.blockEnd;
    }
    activeRgCtx.group.passageType = classifyPassageType(
      activeRgCtx.group.instructions ?? "",
      built.text
    );
    activeRgCtx.embeddedBlanks = extractEmbeddedBlanks(
      built.text,
      activeRgCtx.group.instructions ?? "",
      blankPatterns
    );
    if (activeRgCtx.embeddedBlanks.length > 0) activeRgCtx.group.passageType = "cloze";
    activeRgCtx.group.expectedQuestionNumbers = activeRgCtx.embeddedBlanks.map(
      (b) => b.number
    );
  };

  const flushQuestion = () => {
    flushDetachedSet();
    if (!currentQ) return;
    questionBuilders.push(currentQ);
    currentQ = null;
  };

  let supplementarySection: keyof typeof supplementaryNotes | null = null;
  let sectionId = 0;
  for (let idx = 0; idx < mainBlocks.length; idx += 1) {
    const block = mainBlocks[idx];
    const trimmed = block.rawText.trim();
    const blockIdx = block.blockIndex ?? idx;

    // 1. Section divider outside active reading passage resets active group
    const isTemplateSection = templateMatchers.sectionRes.some((re) => re.test(trimmed));
    if (
      (SECTION_DIVIDER_RE.test(trimmed) || isTemplateSection) &&
      !READING_CUE_RE.test(trimmed)
    ) {
      finalizePassage();
      flushQuestion();
      activeRgCtx = null;
      supplementarySection = null;
      sectionId += 1;
      documentOutline.push({
        id: uid("sec"),
        kind: "section",
        title: trimmed.slice(0, 120),
        pageNumber: block.pageNumber,
        blockStart: blockIdx,
        blockEnd: blockIdx,
      });
      continue;
    }

    // 2. Reading Passage Cue (checked BEFORE QUESTION_START_RE so "Question 63-70: Read..." stays Reading Group)
    const isTemplatePassage = templateMatchers.passageRes.some((re) => re.test(trimmed));
    const rangeInstruction = /^(?:questions?|câu)\s*\d+\s*(?:to|[-–—]|đến)\s*\d+/iu.test(trimmed);
    const explicitBlankBlock = !collectingPassage && !QUESTION_START_RE.test(trimmed) &&
      extractEmbeddedBlanks(trimmed, "", blankPatterns).length > 0 &&
      (isLikelyPassageTitle(block) || hasReadingContextEvidence(mainBlocks, idx));
    const titleBeforeBlanks = !collectingPassage && isLikelyPassageTitle(block) &&
      extractEmbeddedBlanks(mainBlocks[idx + 1]?.rawText ?? "", "", blankPatterns).length > 0;
    const nextText = mainBlocks[idx + 1]?.rawText.trim() ?? "";
    const nextIsPassage = nextText.length >= 100 &&
      !QUESTION_START_RE.test(nextText) && !splitInlineChoices(nextText).length;
    const titledPassage = !collectingPassage && nextIsPassage && isLikelyPassageTitle(block) &&
      hasReadingContextEvidence(mainBlocks, idx + 1);
    const structuralPassage = explicitBlankBlock || titleBeforeBlanks || titledPassage;
    if (settings.detectReadingGroups &&
      (READING_CUE_RE.test(trimmed) || SHARED_CONTENT_HEADING_RE.test(trimmed) || isTemplatePassage || rangeInstruction || structuralPassage)) {
      finalizePassage();
      flushQuestion();

      supplementarySection = null;
      const groupId = uid("rg");
      const newGroup: ParsedReadingGroup = {
        tempId: groupId,
        title: `Reading Group ${groupContexts.length + 1}`,
        instructions: structuralPassage ? null : trimmed,
        passageType: "comprehension",
        passageContent: makeSimpleDoc(""),
        passageText: "",
        passageMedia: [],
        orderIndex: groupContexts.length,
        sourcePage: block.pageNumber,
      };
      activeRgCtx = {
        group: newGroup,
        passageBlocks: structuralPassage ? [block] : [],
        embeddedBlanks: [],
        detachedOptionSets: [],
      };
      groupContexts.push(activeRgCtx);
      const outline: DocumentOutlineNode = {
        id: groupId,
        kind: "reading_group",
        title: trimmed.slice(0, 100),
        pageNumber: block.pageNumber,
        blockStart: blockIdx,
        blockEnd: blockIdx,
      };
      activeRgCtx.outline = outline;
      documentOutline.push(outline);
      collectingPassage = true;
      continue;
    }

    if (QUESTION_START_RE.test(trimmed) || isTemplateSection || isTemplatePassage) {
      supplementarySection = null;
    }
    const supplementaryHeading = [
      ["vocabularyNotes", VOCAB_SECTION_RE],
      ["translations", TRANSLATION_SECTION_RE],
      ["teacherNotes", TEACHER_NOTE_RE],
    ] as const;
    const heading = supplementaryHeading.find(([, pattern]) => pattern.test(trimmed));
    const belongsToExplanation = currentQ && settings.extractExplanations &&
      (currentQ.inExplanation || (currentQ.optionBlocks.length >= 2 && hasExplanationColor(block)));
    if (heading && (!belongsToExplanation || heading[0] === "teacherNotes")) {
      finalizePassage();
      flushQuestion();
      supplementarySection = heading[0];
      const text = trimmed.match(heading[1])?.[1]?.trim();
      if (text) supplementaryNotes[supplementarySection].push(text);
      continue;
    }
    if (supplementarySection) {
      supplementaryNotes[supplementarySection].push(trimmed);
      continue;
    }

    // 3. Option Table (inside Reading Group OR directly attached to active standalone Question)
    const tableOptionSets = settings.detectOptions
      ? tryExtractOptionSetsFromTable(block)
      : null;
    if (tableOptionSets && !currentQ?.inExplanation) {
      if (currentQ && tableOptionSets.length === 1 &&
        (tableOptionSets[0].numberHint === null || tableOptionSets[0].numberHint === currentQ.originalQuestionNumber) &&
        !tableOptionSets[0].entries.some((entry) => currentQ?.optionBlocks.some((option) => option.label === entry.label))) {
        for (const entry of tableOptionSets[0].entries) {
          currentQ.optionBlocks.push({
            label: entry.label,
            block: entry.rawBlock,
            contentText: entry.contentText,
            starred: entry.starred,
            runs: entry.runs,
          });
        }
        currentQ.rawLines.push(trimmed);
        currentQ.blockEnd = blockIdx;
        continue;
      }
      if (activeRgCtx) {
        finalizePassage();
        flushQuestion();
        for (const tSet of tableOptionSets) {
          activeRgCtx.detachedOptionSets.push({
            id: uid("optset"),
            numberHint: tSet.numberHint,
            entries: tSet.entries,
            sourcePage: tSet.sourcePage,
            rawText: tSet.rawText,
          });
        }
        continue;
      }
    }

    // 4. Detached Option Set immediately after a Cloze Passage (no explicit Question N prefix)
    const detachedChoices = settings.detectOptions ? splitInlineChoices(trimmed) : [];
    const nextTrimmed = mainBlocks[idx + 1]?.rawText.trim() ?? "";
    const looksLikeOptionStartSequence =
      detachedChoices.length >= 2 ||
      (detachedChoices.length === 1 &&
        detachedChoices[0].label === "A" &&
        /^(\*?)\s*B\s*[.)]\s+/i.test(nextTrimmed));

    if (
      activeRgCtx &&
      !currentQ &&
      (looksLikeOptionStartSequence || activeDetachedSet !== null) &&
      !QUESTION_START_RE.test(trimmed)
    ) {
      finalizePassage();
      if (detachedChoices.length > 0) {
        for (const ch of detachedChoices) {
          if (
            ch.label === "A" &&
            activeDetachedSet &&
            activeDetachedSet.entries.some((e) => e.label === "A")
          ) {
            flushDetachedSet();
          }
          if (!activeDetachedSet) {
            activeDetachedSet = {
              id: uid("optset"),
              numberHint: null,
              entries: [],
              sourcePage: block.pageNumber,
              rawText: trimmed,
            };
          } else {
            activeDetachedSet.rawText = `${activeDetachedSet.rawText}\n${trimmed}`.trim();
          }
          activeDetachedSet.entries.push({
            label: ch.label,
            contentText: ch.content,
            starred: ch.starred,
            runs: sourceRuns(block, ch.start, ch.end),
            rawBlock: block,
          });
        }
        continue;
      }
    }

    // 5. Explicit Question Start (Template patterns checked first, then adaptive QUESTION_START_RE)
    // Guard: ignore table blocks starting with prose unless they contain an option line
    const isContentTable = block.kind === "table" && !tableOptionSets;
    let templateQMatch: RegExpMatchArray | null = null;
    if (!isContentTable && templateMatchers.questionRes.length > 0) {
      for (const re of templateMatchers.questionRes) {
        const m = trimmed.match(re);
        if (m) {
          templateQMatch = m;
          templateMatchHits += 1;
          break;
        }
      }
    }
    const qMatch = !isContentTable && !rangeInstruction
      ? templateQMatch ?? trimmed.match(QUESTION_START_RE)
      : null;
    const bareNumber = !templateQMatch && qMatch?.[6] !== undefined;
    const bareStem = qMatch?.[7] ?? "";
    const nextBlock = mainBlocks[idx + 1];
    const bareNumberHasEvidence = !block.isListItem && (
      (bareNumber && splitPromptAndLeadingOptions(bareStem).inlineOptions.length > 0) ||
      (!collectingPassage && ((/[?:]$/.test(bareStem) && !currentQ?.inExplanation) ||
        splitInlineChoices(nextTrimmed)[0]?.label === "A" ||
        Boolean(nextBlock && tryExtractOptionSetsFromTable(nextBlock)))));
    const candidateNumber = Number(templateQMatch?.[1] ?? qMatch?.[1] ?? qMatch?.[4] ?? qMatch?.[6]);
    if (qMatch && Number.isSafeInteger(candidateNumber) && candidateNumber > 0 && (!bareNumber || bareNumberHasEvidence)) {
      finalizePassage();
      flushQuestion();

      const qNum = candidateNumber;
      const range = activeRgCtx?.group.instructions?.match(QUESTION_RANGE_RE);
      if (range && (qNum < Number(range[1]) || qNum > Number(range[2]))) {
        activeRgCtx = null;
      }
      const rawRest = templateQMatch
        ? (templateQMatch[2] ?? "").trim()
        : (qMatch[2] ?? qMatch[3] ?? qMatch[5] ?? qMatch[7] ?? "").trim();
      const { promptPart, inlineOptions, optionOffset = 0 } = settings.detectOptions
        ? splitPromptAndLeadingOptions(rawRest)
        : { promptPart: rawRest, inlineOptions: [] };

      const restStart = trimmed.length - rawRest.length;
      const originalLabel = trimmed.slice(0, restStart).trimEnd().replace(/[:.)–—-]$/u, "").trimEnd();
      const promptRuns = sourceRuns(block, restStart, restStart + promptPart.length);
      const initialPromptBlocks: NormalizedDocumentBlock[] =
        promptPart || block.images.length > 0
          ? [{ ...block, rawText: promptPart, runs: promptRuns }]
          : [];

      currentQ = {
        tempId: uid("q"),
        questionNumber: qNum,
        originalQuestionNumber: qNum,
        originalLabel,
        sectionId,
        blankReference: null,
        readingGroupTempId: activeRgCtx ? activeRgCtx.group.tempId : null,
        promptBlocks: initialPromptBlocks,
        statements: [],
        optionBlocks: inlineOptions.map((ch) => ({
          label: ch.label,
          block,
          contentText: ch.content,
          starred: ch.starred,
          runs: sourceRuns(block, restStart + optionOffset + ch.start, restStart + optionOffset + ch.end),
        })),
        inlineAnswerLabels: [],
        explanationBlocks: [],
        explanationSource: null,
        explanationConfidence: null,
        inExplanation: false,
        sourcePage: block.pageNumber,
        blockStart: blockIdx,
        blockEnd: blockIdx,
        rawLines: [trimmed],
        extraWarnings: [],
      };
      continue;
    }

    // 6. Accumulate Passage Content while reading a Passage before its first question/options
    if (collectingPassage && activeRgCtx) {
      activeRgCtx.passageBlocks.push(block);
      continue;
    }

    // 7. Outside any active Question: check contextual evidence before creating unlabelled reading passage; otherwise preserve in unclassifiedBlocks
    if (!currentQ) {
      if (
        settings.detectReadingGroups &&
        !isContentTable &&
        trimmed.length >= 200 &&
        !/^[A-Fa-f][.)]\s+/.test(trimmed) &&
        hasReadingContextEvidence(mainBlocks, idx)
      ) {
        flushDetachedSet();
        const groupId = uid("rg");
        const newGroup: ParsedReadingGroup = {
          tempId: groupId,
          title: `Reading Group ${groupContexts.length + 1}`,
          instructions: null,
          passageType: classifyPassageType("", trimmed),
          passageContent: makeSimpleDoc(trimmed),
          passageText: trimmed,
          passageMedia: block.images,
          orderIndex: groupContexts.length,
          sourcePage: block.pageNumber,
        };
        activeRgCtx = {
          group: newGroup,
          passageBlocks: [block],
          embeddedBlanks: [],
          detachedOptionSets: [],
        };
        groupContexts.push(activeRgCtx);
        collectingPassage = true;
      } else if (trimmed.length > 0 || block.images.length > 0) {
        unclassifiedBlocks.push({
          id: uid("uncls"),
          rawText: trimmed,
          contentJson: buildRichTextFromBlocks([block]).doc,
          pageNumber: block.pageNumber,
          blockIndex: blockIdx,
          reason: isContentTable
            ? "Bảng biểu nằm ngoài câu hỏi/bài đọc"
            : "Đoạn văn nằm ngoài ranh giới câu hỏi — giữ lại để giáo viên kiểm tra",
        });
      }
      continue;
    }

    // Inside active Question
    currentQ.rawLines.push(trimmed);
    currentQ.blockEnd = blockIdx;

    if (currentQ.inExplanation) {
      currentQ.explanationBlocks.push(block);
      continue;
    }

    // Inline Answer hint
    const ansMatch = trimmed.match(INLINE_ANSWER_RE);
    if (ansMatch) {
      const targets = ansMatch[1]
        .split(/[,;/\s]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      if (settings.extractAnswerKeys && allowExplicitKeys) currentQ.inlineAnswerLabels = targets;
      continue;
    }

    const inlineChoices = settings.detectOptions ? splitInlineChoices(trimmed) : [];
    const nextChoice = splitInlineChoices(nextTrimmed)[0];
    const moreOptionsFollow = nextChoice && nextChoice.label !== "A" &&
      !currentQ.optionBlocks.some((option) => option.label === nextChoice.label);
    const highlightedExplanation = !inlineChoices.length && !tableOptionSets &&
      currentQ.optionBlocks.length >= 2 && hasExplanationColor(block) && !moreOptionsFollow;
    const expMatch = trimmed.match(INLINE_EXPLANATION_RE);
    if (
      settings.extractExplanations && !inlineChoices.length && !tableOptionSets &&
      (expMatch || highlightedExplanation)
    ) {
      currentQ.inExplanation = true;
      currentQ.explanationSource = expMatch ? "inline_below" : "background_highlight";
      currentQ.explanationConfidence = expMatch ? "high" : "medium";
      const bodyTxt = expMatch ? expMatch[1].trim() : trimmed;
      if (bodyTxt || block.images.length > 0 || block.tableRows?.length) {
        currentQ.explanationBlocks.push({
          ...block,
          rawText: bodyTxt,
          runs: expMatch ? sourceRuns(block, trimmed.lastIndexOf(bodyTxt)) : block.runs,
        });
      }
      continue;
    }

    if (currentQ.inExplanation) {
      currentQ.explanationBlocks.push(block);
      continue;
    }

    // Detect lowercase statements (a., b., c., d., e.) for Sentence Ordering BEFORE option matching
    if (currentQ.optionBlocks.length === 0) {
      const stmtItems = extractInlineStatements(trimmed);
      if (stmtItems.length > 0) {
        currentQ.statements.push(...stmtItems);
        currentQ.promptBlocks.push(block);
        continue;
      }
    }

    if (inlineChoices.length > 0) {
      for (const ch of inlineChoices) {
        currentQ.optionBlocks.push({
          label: ch.label,
          block,
          contentText: ch.content,
          starred: ch.starred,
          runs: sourceRuns(block, ch.start, ch.end),
        });
      }
      continue;
    }

    // Continuation block belongs to prompt (before options) or last option
    if (currentQ.optionBlocks.length === 0) {
      currentQ.promptBlocks.push(block);
    } else {
      const lastOpt = currentQ.optionBlocks[currentQ.optionBlocks.length - 1];
      // A trailing paragraph can be preserved for review without using it as answer evidence.
      if (!moreOptionsFollow) lastOpt.answerMarkRunLimit ??= lastOpt.runs.length;
      lastOpt.runs = [...lastOpt.runs, { text: "\n" }, ...block.runs];
      lastOpt.block = { ...lastOpt.block, images: [...lastOpt.block.images, ...block.images] };
      lastOpt.contentText = `${lastOpt.contentText}\n${trimmed}`.trim();
    }
  }

  finalizePassage();
  flushQuestion();

  // Stage 3: Reconcile Cloze Blanks & Detached Option Sets per Reading Group
  const unmatchedOptionSets: UnmatchedOptionSet[] = [];
  const questionsByGroup = new Map<string, QuestionBuilder[]>();
  for (const question of questionBuilders) {
    if (!question.readingGroupTempId) continue;
    const groupQuestions = questionsByGroup.get(question.readingGroupTempId) ?? [];
    groupQuestions.push(question);
    questionsByGroup.set(question.readingGroupTempId, groupQuestions);
  }

  for (const ctx of groupContexts) {
    const groupId = ctx.group.tempId;
    const blanks = ctx.embeddedBlanks;
    const blankMap = new Map<number, EmbeddedBlankInfo>(blanks.map((b) => [b.number, b]));
    const groupQuestions = questionsByGroup.get(groupId) ?? [];

    // Enrich explicit blank questions whose promptText was empty (e.g. "63. A. foo B. bar")
    for (const qb of groupQuestions) {
      const qNum = qb.originalQuestionNumber ?? qb.questionNumber;
      const blankInfo = qNum ? blankMap.get(qNum) : undefined;
      if (blankInfo) qb.blankReference = blankInfo.blankReference;
    }

    // Helper to convert a DetachedOptionSet into optionBlocks cleanly
    const toOptionBlocks = (set: (typeof ctx.detachedOptionSets)[number]) =>
      set.entries.map((entry) => ({
        label: entry.label,
        block: entry.rawBlock,
        contentText: entry.contentText,
        starred: entry.starred,
        runs: entry.runs,
      }));

    // 3a. First associate detachedOptionSets carrying an explicit numberHint (e.g. table row "63 | A... | ...")
    const unnumberedDetached: typeof ctx.detachedOptionSets = [];
    for (const dSet of ctx.detachedOptionSets) {
      if (dSet.numberHint !== null) {
        const existingQ = groupQuestions.find(
          (q) => (q.originalQuestionNumber ?? q.questionNumber) === dSet.numberHint
        );
        if (existingQ && existingQ.optionBlocks.length === 0) {
          existingQ.optionBlocks = toOptionBlocks(dSet);
          continue;
        }
        if (!existingQ && dSet.entries.length >= 2) {
          const blankInfo = blankMap.get(dSet.numberHint);
          const qb: QuestionBuilder = {
            tempId: uid("q"),
            questionNumber: dSet.numberHint,
            originalQuestionNumber: dSet.numberHint,
            originalLabel: dSet.entries[0].originalLabel ?? String(dSet.numberHint),
            sectionId: -1,
            blankReference: blankInfo?.blankReference ?? null,
            readingGroupTempId: groupId,
            promptBlocks: [],
            statements: [],
            optionBlocks: toOptionBlocks(dSet),
            inlineAnswerLabels: [],
            explanationBlocks: [],
            explanationSource: null,
            explanationConfidence: null,
            inExplanation: false,
            sourcePage: dSet.sourcePage,
            blockStart: dSet.entries[0].rawBlock.blockIndex ?? 0,
            blockEnd: dSet.entries.at(-1)?.rawBlock.blockIndex ?? 0,
            rawLines: [dSet.rawText],
            extraWarnings: [],
          };
          questionBuilders.push(qb);
          groupQuestions.push(qb);
          continue;
        }
      }
      unnumberedDetached.push(dSet);
    }

    // 3b. Match remaining unnumbered detached sets against remaining unmatched blanks ONLY when 1-to-1 unambiguous
    const coveredBlankNums = new Set(
      groupQuestions
        .map((q) => q.originalQuestionNumber ?? q.questionNumber)
        .filter((n): n is number => typeof n === "number")
    );
    const missingBlanks = blanks.filter((b) => !coveredBlankNums.has(b.number));

    for (const blank of missingBlanks) {
      warnings.push(`UNMATCHED_BLANK: "${ctx.group.title}" — ${blank.blankReference} chưa có câu hỏi tương ứng.`);
    }
    for (const set of unnumberedDetached) {
      unmatchedOptionSets.push({
        id: set.id,
        sourceHint: set.numberHint,
        readingGroupTempId: groupId,
        options: set.entries.map((entry) => ({
          label: entry.label,
          contentJson: makeSimpleDoc(entry.contentText),
          contentText: entry.contentText,
          isCorrect: false,
        })),
        sourcePage: set.sourcePage,
        rawText: set.rawText,
      });
    }
    if (unnumberedDetached.length) {
      warnings.push(`UNMATCHED_OPTIONS: "${ctx.group.title}" — ${unnumberedDetached.length} bộ phương án cần được gán thủ công.`);
    }

    // Without a source link, keep document-level notes in the supplementary section.
    if (groupContexts.length === 1 && supplementaryNotes.vocabularyNotes.length > 0 && !ctx.group.vocabularyNotes) {
      ctx.group.vocabularyNotes = supplementaryNotes.vocabularyNotes.join("\n");
    }
    if (groupContexts.length === 1 && supplementaryNotes.translations.length > 0 && !ctx.group.vietnameseTranslation) {
      ctx.group.vietnameseTranslation = supplementaryNotes.translations.join("\n");
    }
  }

  questionBuilders.sort((a, b) => a.blockStart - b.blockStart);

  const numberScopes = new Map<string, number>();
  const documentNumbers = new Map<number, number>();
  const numberScope = (qb: QuestionBuilder) =>
    `${qb.readingGroupTempId ?? qb.sectionId}:${qb.originalQuestionNumber}`;
  for (const qb of questionBuilders) {
    const num = qb.originalQuestionNumber;
    if (typeof num !== "number") continue;
    const scope = numberScope(qb);
    numberScopes.set(scope, (numberScopes.get(scope) ?? 0) + 1);
    documentNumbers.set(num, (documentNumbers.get(num) ?? 0) + 1);
  }
  const duplicateNumbers = new Set<number>();

  // Stage 4: Finalize Structured Questions & Answer Keys & Explanations
  const questions: ParsedStructuredQuestion[] = questionBuilders.map((qb, index) => {
    const extractedPrompt = buildRichTextFromBlocks(qb.promptBlocks);
    const builtPrompt = /[\p{L}\p{N}\p{S}]/u.test(extractedPrompt.text) || extractedPrompt.images.length
      ? extractedPrompt
      : { ...extractedPrompt, text: qb.originalLabel, doc: makeSimpleDoc(qb.originalLabel) };
    const builtExp =
      qb.explanationBlocks.length > 0
        ? buildRichTextFromBlocks(qb.explanationBlocks, true)
        : null;

    const marked = settings.extractAnswerKeys && formatting?.answerColorEnabled !== false
      ? qb.optionBlocks.filter((option) => option.runs.some((run, runIndex) =>
          runIndex < (option.answerMarkRunLimit ?? option.runs.length) &&
          /[\p{L}\p{N}\p{S}]/u.test(run.text) &&
          colorMatches(run, answerPattern, formatting?.answerColorSource)))
      : [];
    const selectMultiple = /select (?:all|multiple)|choose (?:all|multiple)|chọn (?:tất cả|nhiều)/iu.test(builtPrompt.text);
    const formatSource = marked.length
      ? formatting?.answerColorSource === "font" ? "font_color" : "background_highlight"
      : null;
    const formatDetectedLabels = marked.map((option) => option.label);

    const starredLabels = qb.optionBlocks.filter((o) => settings.extractAnswerKeys && allowExplicitKeys && o.starred).map((o) => o.label);
    const inlineLabels =
      qb.inlineAnswerLabels.length > 0
        ? qb.inlineAnswerLabels
        : starredLabels.length > 0
          ? starredLabels
          : formatDetectedLabels;

    const inlineSource =
      qb.inlineAnswerLabels.length > 0
        ? "inline_key"
        : starredLabels.length > 0
          ? "asterisk_marker"
          : formatSource;

    const lookupNum = qb.originalQuestionNumber ?? qb.questionNumber;
    const uniqueOriginal = lookupNum != null && documentNumbers.get(lookupNum) === 1;
    const trailingLabels =
      allowExplicitKeys && lookupNum && uniqueOriginal && trailingAnswers.has(lookupNum)
        ? trailingAnswers.get(lookupNum)!
        : [];

    const qWarnings: string[] = [...qb.extraWarnings];
    if (lookupNum && !uniqueOriginal && ((allowExplicitKeys && trailingAnswers.has(lookupNum)) || trailingSolutions.has(lookupNum))) {
      qWarnings.push("Không thể gán đáp án hoặc lời giải cuối tài liệu vì số gốc xuất hiện ở nhiều vị trí.");
    }
    let resolvedLabels: string[] = [];
    let detectedSource: string | null = null;

    if (inlineLabels.length > 0 && trailingLabels.length > 0) {
      const a = [...inlineLabels].sort().join(",");
      const b = [...trailingLabels].sort().join(",");
      if (a !== b) {
        qWarnings.push(
          `Xung đột đáp án: tài liệu (${inlineSource}) gợi ý [${a}] nhưng bảng đáp án cuối ghi [${b}]. Giáo viên cần xác nhận.`
        );
        detectedSource = "conflict";
      } else {
        resolvedLabels = inlineLabels;
        detectedSource = inlineSource;
      }
    } else if (inlineLabels.length > 0) {
      resolvedLabels = inlineLabels;
      detectedSource = inlineSource;
    } else if (trailingLabels.length > 0 && allowExplicitKeys) {
      resolvedLabels = trailingLabels;
      detectedSource = "trailing_answer_table";
    }

    const isTrueFalse = qb.optionBlocks.length === 2 &&
      qb.optionBlocks.some((option) => /^(đúng|true)$/i.test(option.contentText)) &&
      qb.optionBlocks.some((option) => /^(sai|false)$/i.test(option.contentText));
    if ((resolvedLabels.length > 1 || marked.length > 1) && (!selectMultiple || isTrueFalse)) {
      qWarnings.push("MULTIPLE_CORRECT_ANSWERS: Có nhiều đáp án đánh dấu trong câu chọn một phương án.");
      resolvedLabels = [];
      detectedSource = "conflict";
    }
    if (new Set(qb.optionBlocks.map((option) => option.label)).size !== qb.optionBlocks.length) {
      qWarnings.push("DUPLICATE_OPTION_LABEL: Câu hỏi có nhãn phương án trùng.");
      resolvedLabels = [];
      detectedSource = "conflict";
    }

    // Link trailing solution by original question number
    let expContent = builtExp?.doc ?? null;
    let expText = builtExp?.text ?? "";
    let expMedia = builtExp?.images ?? [];
    let expSource = qb.explanationSource;
    let expConfidence = qb.explanationConfidence;

    if (!builtExp && uniqueOriginal && lookupNum && trailingSolutions.has(lookupNum)) {
      const tBuilt = buildRichTextFromBlocks(trailingSolutions.get(lookupNum)!, true);
      expContent = tBuilt.doc;
      expText = tBuilt.text;
      expMedia = tBuilt.images;
      expSource = "trailing_solutions";
      expConfidence = "high";
    }

    const correctSet = new Set(resolvedLabels);
    const options: ParsedStructuredOption[] = qb.optionBlocks.map((ob, optionIndex) => ({
      id: `${qb.tempId}-option-${optionIndex + 1}`,
      label: ob.label,
      contentJson: buildRichTextFromBlocks([{
        ...ob.block,
        kind: "paragraph",
        rawText: ob.contentText,
        runs: optionContentRuns(ob.runs, ob.label, ob.contentText),
        images: ob.block.kind === "table" || qb.promptBlocks.some((block) => block.blockIndex === ob.block.blockIndex)
          ? []
          : ob.block.images,
      }]).doc,
      contentText: ob.contentText,
      isCorrect: correctSet.has(ob.label),
      detectedByHighlightOrColor: marked.includes(ob),
      detectionHint: marked.includes(ob) ? formatSource : null,
    }));

    let qType: ParsedStructuredQuestion["questionType"] = "single_choice";
    const hasOrderingSequenceOptions =
      options.length >= 2 &&
      options.filter((o) => ORDERING_SEQUENCE_RE.test(o.contentText.trim())).length >= 2;
    const isEssayPrompt =
      /\b(?:write\s+an?\s+(?:essay|paragraph|letter|email)|viết\s+(?:đoạn\s*văn|bài\s*văn|bài\s*luận|thư)|tự\s*luận)\b/i.test(
        builtPrompt.text
      );
    const isMatchingPrompt =
      /\b(?:match\s+(?:the\s+)?(?:items|column|headings)|nối\s+cột|ghép\s+đôi)\b/i.test(
        builtPrompt.text
      );

    const sentenceOrdering = qb.statements.length >= 2 || hasOrderingSequenceOptions;
    if (sentenceOrdering && options.length === 0) {
      qType = "ordering";
    } else if (options.length === 0) {
      if (isMatchingPrompt) {
        qType = "matching";
      } else if (isEssayPrompt) {
        qType = "essay";
      } else {
        qType =
          builtPrompt.text.includes("___") ||
          /\(\d+\)/.test(builtPrompt.text) ||
          qb.blankReference
            ? "fill_in_blank"
            : "short_answer";
      }
    } else if (isTrueFalse) {
      qType = "true_false";
    } else if (selectMultiple) {
      qType = "multiple_choice";
    }

    if (typeof lookupNum === "number" && (numberScopes.get(numberScope(qb)) ?? 0) > 1) {
      duplicateNumbers.add(lookupNum);
      qWarnings.push(`DUPLICATE_ORIGINAL_NUMBER: Trùng số thứ tự câu hỏi gốc (#${lookupNum}) trong tài liệu.`);
    }
    if (options.length > 0 && options.length < 2) {
      qWarnings.push("MISSING_OPTIONS: Thiếu phương án trả lời đầy đủ (cần ít nhất 2 phương án).");
    }
    if (options.length > 0 && resolvedLabels.length === 0 && detectedSource !== "conflict") {
      qWarnings.push("MISSING_CORRECT_ANSWER: Không tìm thấy đáp án đúng trong tài liệu — giữ trạng thái chưa xác định.");
    }
    if (!builtPrompt.text && builtPrompt.images.length === 0) {
      qWarnings.push("Nội dung câu hỏi bị trống hoặc không đọc được.");
    }

    const confidence: "high" | "medium" | "low" =
      detectedSource === "conflict" ||
      qb.extraWarnings.length > 0 ||
      qWarnings.length >= 2 ||
      !builtPrompt.text
        ? "low"
        : qWarnings.length === 1
          ? "medium"
          : "high";

    const confidenceScore =
      confidence === "high" ? 95 : confidence === "medium" ? 72 : 42;
    const paragraphRef = extractParagraphReference(builtPrompt.text);

    documentOutline.push({
      id: qb.tempId,
      kind: "question",
      title: `${lookupNum ? `Câu ${lookupNum}: ` : ""}${builtPrompt.text.slice(0, 80)}`,
      pageNumber: qb.sourcePage,
      blockStart: qb.blockStart,
      blockEnd: qb.blockEnd,
    });

    return {
      tempId: qb.tempId,
      questionNumber: qb.questionNumber,
      displayOrder: index + 1,
      originalLabel: qb.originalLabel,
      sectionId: qb.sectionId,
      correctOptionIds: options.flatMap((option) => option.isCorrect && option.id ? [option.id] : []),
      originalQuestionNumber: qb.originalQuestionNumber ?? qb.questionNumber ?? null,
      blankReference: qb.blankReference ?? null,
      paragraphReference: paragraphRef,
      questionType: qType,
      sentenceOrdering,
      readingGroupTempId: qb.readingGroupTempId,
      promptJson: builtPrompt.doc,
      promptText: builtPrompt.text,
      statements: qb.statements.length > 0 ? qb.statements : undefined,
      points: 1,
      options,
      detectedAnswerSource: detectedSource,
      explanationContent: expContent,
      explanationText: expText,
      explanationMedia: expMedia,
      explanationSource: expSource,
      explanationConfidence: expConfidence,
      extractionStatus: qWarnings.length > 0 ? "needs_review" : "auto_extracted",
      extractionConfidence: confidence,
      confidenceScore,
      sourceLocation: {
        page: qb.sourcePage,
        blockStart: qb.blockStart,
        blockEnd: qb.blockEnd,
      },
      warnings: qWarnings,
      sourcePage: qb.sourcePage,
      rawOcrText: qb.rawLines.join("\n"),
    };
  });

  const finalGroups = groupContexts.map((context) => context.group);
  if (unclassifiedBlocks.length) {
    warnings.push(`UNCLASSIFIED_CONTENT: Có ${unclassifiedBlocks.length} khối nội dung cần phân loại.`);
  }

  if (questions.length === 0) {
    warnings.push("Chưa tách được câu hỏi có cấu trúc từ tài liệu này.");
  }

  const fallbackTriggered = Boolean(
    templateContext &&
      (templateMatchers.questionRes.length > 0 ||
        templateMatchers.sectionRes.length > 0 ||
        templateMatchers.passageRes.length > 0) &&
      templateMatchHits === 0 &&
      questions.length > 0
  );

  if (fallbackTriggered && templateContext) {
    warnings.push(
      `Mẫu "${templateContext.name}" không khớp cấu trúc đề thi này — hệ thống đã tự động chuyển sang nhận diện thích ứng.`
    );
  }

  const validationSummary = summarizeExtractionValidation({
    questions,
    readingGroups: finalGroups,
    duplicateNumbers: [...duplicateNumbers],
    warnings,
    unmatchedOptionSets,
    unclassifiedBlocks,
  });

  return {
    readingGroups: finalGroups,
    questions,
    rawText: blocks.map((b) => b.rawText).join("\n"),
    warnings,
    unmatchedOptionSets,
    unclassifiedBlocks,
    documentOutline,
    validationSummary,
    templateApplied: templateContext
      ? {
          id: templateContext.id,
          name: templateContext.name,
          matched: !fallbackTriggered,
          fallbackTriggered,
          reason: fallbackTriggered
            ? "Mẫu cấu trúc không khớp với tài liệu tải lên."
            : null,
        }
      : null,
    supplementaryNotes,
  };
}
