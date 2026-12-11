import mammoth from "mammoth";
import type { QuestionType } from "@/types/database";
import type {
  ExtractionTemplateConfig,
  ImportSettingsInput,
  NormalizedDocumentBlock,
  StructuredExtractionOutput,
} from "@/features/imports/document-types";
import { parseDocxToBlocks } from "@/features/imports/docx-structured-parser";
import { parseTxtToBlocks } from "@/features/imports/txt-structured-parser";
import { analyzeStructuredDocument } from "@/features/imports/structured-analyzer";

export interface ParsedImportedQuestion {
  question_number?: number;
  question_type: QuestionType;
  prompt_text: string;
  points: number;
  options: Array<{
    label: string;
    content_text: string;
    is_correct: boolean;
  }>;
  answer_key?: Record<string, unknown>;
  hasDetectedAnswer?: boolean;
  confidence?: "high" | "medium" | "low";
  warnings?: string[];
}

export interface DocumentImportResult {
  providerName: "mammoth_docx" | "pdfjs_text" | "external_ocr" | "manual_fallback";
  ocrSucceeded: boolean;
  notice: string;
  rawText: string;
  hasImagesOrTables?: boolean;
  questions: ParsedImportedQuestion[];
}

export interface DocumentImportProvider {
  process(
    buffer: Buffer,
    fileType: "pdf" | "docx" | "doc" | "png" | "jpg" | "jpeg",
    fileName: string
  ): Promise<DocumentImportResult>;
}

function splitInlineOptions(line: string): Array<{ label: string; text: string; starred: boolean }> {
  // Matches either single-line options or inline multi-options separated by >=2 spaces / tab:
  // e.g. "A. 10   B. 8   C. 80   D. 18" or "*A. Hà Nội"
  const re = /(?:^|(?:\s{2,}|\t))(\*?)\s*([A-F])[.)]\s+/g;
  const matches = Array.from(line.matchAll(re));
  if (matches.length === 0) return [];

  const parts: Array<{ label: string; text: string; starred: boolean }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? line.length) : line.length;
    parts.push({
      starred: m[1] === "*",
      label: m[2].toUpperCase(),
      text: line.slice(start, end).trim(),
    });
  }
  return parts;
}

/**
 * Deterministic text-to-question parser for extracted DOCX / PDF / OCR plain text.
 * Never guesses an answer key when the source document does not provide one.
 */
export function parseExamTextIntoQuestions(rawText: string): ParsedImportedQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const questions: ParsedImportedQuestion[] = [];
  let current: ParsedImportedQuestion | null = null;
  const trailingAnswerMap = new Map<number, string[]>();
  let inAnswerSection = false;

  const answerSectionHeaderRe = /^(?:đáp\s*án|bảng\s*đáp\s*án|answer\s*key|hướng\s*dẫn\s*chấm)\b/i;
  const questionStartRe = /^(?:câu(?:\s*hỏi)?|question|bài)\s*(\d{1,3})\s*[.):]\s*(.*)$|^(\d{1,3})[.)]\s+(.+)$/i;
  const answerHintRe = /^(?:answer|ans|key|đáp\s*án(?:\s*đúng)?)\s*[:=]\s*([A-F](?:\s*[,;/]\s*[A-F])*)$/i;
  const pointHintRe = /^(?:point|points|điểm)\s*[:=]\s*(\d+(?:[.,]\d+)?)$/i;
  const inlinePointRe = /\((\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)\)\s*$/i;
  const keyPairRe = /(?:câu\s*)?(\d{1,3})\s*[.):\-]?\s*([A-F](?:\s*[,;/]\s*[A-F])*)(?=\s|$|[,;])/gi;

  for (const line of lines) {
    if (answerSectionHeaderRe.test(line)) {
      inAnswerSection = true;
      continue;
    }

    if (inAnswerSection) {
      for (const m of line.matchAll(keyPairRe)) {
        const num = Number(m[1]);
        const letters = m[2]
          .split(/[,;/\s]+/)
          .map((x) => x.trim().toUpperCase())
          .filter((x) => /^[A-F]$/.test(x));
        if (num > 0 && letters.length > 0) {
          trailingAnswerMap.set(num, letters);
        }
      }
      continue;
    }

    const qMatch = line.match(questionStartRe);
    if (qMatch) {
      if (current) {
        questions.push(current);
      }
      const qNum = Number(qMatch[1] ?? qMatch[3]);
      let promptRaw = (qMatch[2] ?? qMatch[4] ?? "").trim();
      let points = 1;
      const pInline = promptRaw.match(inlinePointRe);
      if (pInline) {
        points = Number(pInline[1].replace(",", ".")) || 1;
        promptRaw = promptRaw.replace(inlinePointRe, "").trim();
      }
      current = {
        question_number: qNum,
        question_type: "single_choice",
        prompt_text: promptRaw,
        points,
        options: [],
        hasDetectedAnswer: false,
      };
      continue;
    }

    if (!current) continue;

    const ptMatch = line.match(pointHintRe);
    if (ptMatch) {
      current.points = Number(ptMatch[1].replace(",", ".")) || 1;
      continue;
    }

    const ansMatch = line.match(answerHintRe);
    if (ansMatch && current.options.length > 0) {
      const targets = ansMatch[1]
        .split(/[,;/\s]+/)
        .map((x) => x.trim().toUpperCase())
        .filter(Boolean);
      const targetSet = new Set(targets);
      current.options = current.options.map((o) => ({
        ...o,
        is_correct: targetSet.has(o.label),
      }));
      current.hasDetectedAnswer = true;
      if (targets.length > 1) {
        current.question_type = "multiple_choice";
      }
      continue;
    }

    const inlineOpts = splitInlineOptions(line);
    if (inlineOpts.length > 0) {
      for (const opt of inlineOpts) {
        current.options.push({
          label: opt.label,
          content_text: opt.text,
          is_correct: opt.starred,
        });
        if (opt.starred) {
          current.hasDetectedAnswer = true;
        }
      }
      continue;
    }

    // Continuation line of prompt or last option
    if (current.options.length === 0) {
      current.prompt_text = `${current.prompt_text} ${line}`.trim();
    } else {
      const last = current.options[current.options.length - 1];
      last.content_text = `${last.content_text} ${line}`.trim();
    }
  }

  if (current) {
    questions.push(current);
  }

  return questions.map((q) => {
    const warnings: string[] = [];
    let resolved = { ...q };

    // Apply trailing answer key table if inline answer wasn't specified
    if (!resolved.hasDetectedAnswer && resolved.question_number && trailingAnswerMap.has(resolved.question_number)) {
      const targets = trailingAnswerMap.get(resolved.question_number)!;
      const targetSet = new Set(targets);
      resolved = {
        ...resolved,
        hasDetectedAnswer: true,
        question_type: targets.length > 1 ? "multiple_choice" : resolved.question_type,
        options: resolved.options.map((o) => ({
          ...o,
          is_correct: targetSet.has(o.label),
        })),
      };
    }

    if (resolved.options.length === 0) {
      resolved.question_type = "short_answer";
      warnings.push("Chưa phát hiện phương án trắc nghiệm (chuyển sang trả lời ngắn — hãy kiểm tra lại).");
    } else {
      const correctCount = resolved.options.filter((o) => o.is_correct).length;
      if (correctCount > 1) {
        resolved.question_type = "multiple_choice";
      }
      if (correctCount === 0) {
        warnings.push("Tài liệu không cung cấp đáp án đúng — giáo viên cần tự chọn đáp án.");
      }
      if (resolved.options.length < 2) {
        warnings.push("Số lượng phương án dưới 2 lựa chọn — có thể parser nhận diện thiếu.");
      }
    }

    if (!resolved.prompt_text || resolved.prompt_text.length < 3) {
      warnings.push("Nội dung câu hỏi quá ngắn hoặc bị trống.");
    }

    const confidence: "high" | "medium" | "low" =
      warnings.length === 0 ? "high" : resolved.options.length >= 2 ? "medium" : "low";

    return {
      ...resolved,
      confidence,
      warnings,
    };
  });
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const pageTexts: string[] = [];
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      // Preserve line breaks when Y coordinate changes significantly
      let lastY: number | null = null;
      let lineBuf = "";
      const lines: string[] = [];
      for (const item of content.items as Array<{ str?: string; transform?: number[] }>) {
        const str = item.str ?? "";
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (lineBuf.trim()) lines.push(lineBuf.trim());
          lineBuf = str;
        } else {
          lineBuf += (lineBuf && str ? " " : "") + str;
        }
        if (y !== null) lastY = y;
      }
      if (lineBuf.trim()) lines.push(lineBuf.trim());
      pageTexts.push(lines.join("\n"));
    }
    await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
    return pageTexts.join("\n");
  } catch {
    return "";
  }
}

export interface StructuredDocumentImportResult {
  providerName:
    | "docx_structured_xml"
    | "pdfjs_structured"
    | "txt_structured"
    | "external_ocr"
    | "manual_fallback";
  ocrSucceeded: boolean;
  notice: string;
  totalPages?: number | null;
  hasImagesOrTables?: boolean;
  extraction: StructuredExtractionOutput;
}

async function extractPdfStructuredBlocks(
  buffer: Buffer,
  options?: {
    pageStart?: number | null;
    pageEnd?: number | null;
    detectMath?: boolean;
  }
): Promise<{ blocks: NormalizedDocumentBlock[]; totalPages: number }> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const totalPages = doc.numPages ?? 0;
    const start =
      typeof options?.pageStart === "number" && options.pageStart >= 1
        ? Math.min(options.pageStart, totalPages)
        : 1;
    const end =
      typeof options?.pageEnd === "number" && options.pageEnd >= start
        ? Math.min(options.pageEnd, totalPages)
        : totalPages;

    const blocks: NormalizedDocumentBlock[] = [];
    for (let pageNo = start; pageNo <= end; pageNo += 1) {
      const page = await doc.getPage(pageNo);
      const content = await page.getTextContent();
      let lastY: number | null = null;
      let lineBuf = "";
      const flushLine = () => {
        const cleaned = lineBuf.trim();
        if (!cleaned) return;
        blocks.push({
          kind: "paragraph",
          blockIndex: blocks.length,
          pageNumber: pageNo,
          rawText: cleaned,
          runs: [{ text: cleaned }],
          images: [],
        });
      };

      for (const item of content.items as Array<{
        str?: string;
        transform?: number[];
        hasEOL?: boolean;
      }>) {
        const str = item.str ?? "";
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          flushLine();
          lineBuf = str;
        } else {
          lineBuf += (lineBuf && str ? " " : "") + str;
        }
        if (item.hasEOL) {
          flushLine();
          lineBuf = "";
          lastY = null;
          continue;
        }
        if (y !== null) lastY = y;
      }
      flushLine();
    }
    await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
    return { blocks, totalPages };
  } catch {
    return { blocks: [], totalPages: 0 };
  }
}

export class EHubDocumentImportProvider implements DocumentImportProvider {
  async processStructured(
    buffer: Buffer,
    fileType: "pdf" | "docx" | "doc" | "txt" | "png" | "jpg" | "jpeg",
    fileName: string,
    settings: ImportSettingsInput,
    templateContext?: {
      id: string;
      name: string;
      configuration: ExtractionTemplateConfig;
    } | null
  ): Promise<StructuredDocumentImportResult> {
    if (fileType === "txt") {
      const blocks = parseTxtToBlocks(buffer);
      const extraction = analyzeStructuredDocument(blocks, settings, templateContext);
      return {
        providerName: "txt_structured",
        ocrSucceeded: true,
        hasImagesOrTables: false,
        notice:
          extraction.questions.length > 0
            ? `Đã phân tích ${extraction.questions.length} câu hỏi${
                extraction.readingGroups.length > 0
                  ? ` và ${extraction.readingGroups.length} nhóm bài đọc`
                  : ""
              } từ tệp TXT ${fileName}.`
            : `Đã đọc tệp văn bản ${fileName} nhưng chưa tự tách được câu hỏi đánh số.`,
        extraction,
      };
    }

    if (fileType === "docx") {
      try {
        const blocks = await parseDocxToBlocks(buffer, {
          extractImagesAndTables: settings.extractImagesAndTables,
          detectMath: settings.detectMath,
        });
        const extraction = analyzeStructuredDocument(blocks, settings, templateContext);
        const hasImagesOrTables = blocks.some(
          (b) => b.kind === "table" || b.images.length > 0
        );
        return {
          providerName: "docx_structured_xml",
          ocrSucceeded: true,
          hasImagesOrTables,
          notice:
            extraction.questions.length > 0
              ? `Đã phân tích cấu trúc ${extraction.questions.length} câu hỏi${
                  extraction.readingGroups.length > 0
                    ? ` và ${extraction.readingGroups.length} nhóm bài đọc`
                    : ""
                } từ ${fileName}.`
              : `Đã đọc cấu trúc XML từ ${fileName} nhưng chưa tự tách được câu hỏi đánh số. Bạn có thể kiểm tra và chỉnh sửa thủ công.`,
          extraction,
        };
      } catch (err) {
        return {
          providerName: "manual_fallback",
          ocrSucceeded: false,
          notice: `Không thể phân tích DOCX (${
            err instanceof Error ? err.message : "parse error"
          }). File gốc vẫn được lưu an toàn để bạn đối chiếu.`,
          extraction: {
            readingGroups: [],
            questions: [],
            rawText: "",
            warnings: ["Không thể giải mã DOCX."],
          },
        };
      }
    }

    if (fileType === "pdf") {
      const { blocks, totalPages } = await extractPdfStructuredBlocks(buffer, {
        pageStart: settings.pdfPageStart,
        pageEnd: settings.pdfPageEnd,
        detectMath: settings.detectMath,
      });
      if (blocks.length > 0) {
        const extraction = analyzeStructuredDocument(blocks, settings, templateContext);
        const rangeLabel =
          settings.pdfPageStart || settings.pdfPageEnd
            ? ` (trang ${settings.pdfPageStart ?? 1}–${settings.pdfPageEnd ?? totalPages})`
            : "";
        return {
          providerName: "pdfjs_structured",
          ocrSucceeded: true,
          totalPages,
          notice:
            extraction.questions.length > 0
              ? `Đã trích xuất ${extraction.questions.length} câu hỏi${
                  extraction.readingGroups.length > 0
                    ? ` và ${extraction.readingGroups.length} nhóm bài đọc`
                    : ""
                } từ ${fileName}${rangeLabel}.`
              : `Đã đọc lớp văn bản của ${fileName}${rangeLabel} nhưng chưa tự phát hiện câu hỏi chuẩn. Hãy đối chiếu trang PDF gốc bên cạnh.`,
          extraction,
        };
      }
    }

    const ocrKey = process.env.OCR_API_KEY;
    if (!ocrKey) {
      return {
        providerName: "manual_fallback",
        ocrSucceeded: false,
        notice:
          fileType === "pdf"
            ? "Tệp PDF là dạng ảnh scan (không có lớp text) và OCR_API_KEY chưa được cấu hình. File gốc vẫn được lưu và hiển thị để bạn đối chiếu."
            : `Định dạng .${fileType} cần OCR_API_KEY để nhận diện văn bản tự động. File gốc vẫn được lưu an toàn để bạn xem và nhập câu hỏi.`,
        extraction: {
          readingGroups: [],
          questions: [],
          rawText: "",
          warnings: [
            fileType === "pdf"
              ? "PDF scan chưa có OCR provider."
              : `Chưa cấu hình OCR cho tệp .${fileType}.`,
          ],
        },
      };
    }

    return {
      providerName: "external_ocr",
      ocrSucceeded: false,
      notice:
        "OCR_API_KEY đã thiết lập nhưng chưa cấu hình endpoint OCR cụ thể. Hãy đối chiếu file gốc và kiểm tra câu hỏi.",
      extraction: {
        readingGroups: [],
        questions: [],
        rawText: "",
        warnings: ["Endpoint OCR ngoài chưa được cấu hình."],
      },
    };
  }

  async process(
    buffer: Buffer,
    fileType: "pdf" | "docx" | "doc" | "png" | "jpg" | "jpeg",
    fileName: string
  ): Promise<DocumentImportResult> {
    // 1. Word (.docx) extraction runs natively on the server via mammoth
    if (fileType === "docx") {
      try {
        const [rawRes, htmlRes] = await Promise.all([
          mammoth.extractRawText({ buffer }),
          mammoth.convertToHtml({ buffer }),
        ]);
        const rawText = rawRes.value ?? "";
        const html = htmlRes.value ?? "";
        const hasImagesOrTables = /<img|<table/i.test(html);
        const questions = parseExamTextIntoQuestions(rawText);
        return {
          providerName: "mammoth_docx",
          ocrSucceeded: true,
          hasImagesOrTables,
          notice:
            questions.length > 0
              ? `Đã trích xuất ${questions.length} câu hỏi có cấu trúc từ ${fileName}.${
                  hasImagesOrTables
                    ? " Phát hiện hình ảnh/bảng biểu trong file gốc — hãy đối chiếu bản gốc và bổ sung hình vào câu hỏi nếu cần."
                    : ""
                }`
              : `Đã đọc văn bản từ ${fileName}, nhưng chưa tự nhận diện được câu hỏi đánh số. Bạn có thể xem văn bản gốc hoặc thêm câu hỏi thủ công.`,
          rawText,
          questions,
        };
      } catch (err) {
        return {
          providerName: "manual_fallback",
          ocrSucceeded: false,
          notice: `Không thể giải mã DOCX (${
            err instanceof Error ? err.message : "parse error"
          }). Tệp gốc đã được lưu an toàn; bạn có thể đối chiếu và nhập câu hỏi thủ công.`,
          rawText: "",
          questions: [],
        };
      }
    }

    // 2. PDF selectable text extraction using pdfjs-dist on the server
    if (fileType === "pdf") {
      const pdfText = await extractPdfText(buffer);
      if (pdfText.trim().length > 20) {
        const questions = parseExamTextIntoQuestions(pdfText);
        return {
          providerName: "pdfjs_text",
          ocrSucceeded: true,
          notice:
            questions.length > 0
              ? `Đã tách ${questions.length} câu hỏi từ lớp văn bản của ${fileName}. Hãy rà soát đáp án, công thức và hình ảnh đối chiếu với file PDF gốc bên cạnh.`
              : `Đã đọc văn bản từ ${fileName} nhưng chưa phát hiện câu hỏi theo mẫu chuẩn. Hãy đối chiếu file PDF bên cạnh để chỉnh sửa.`,
          rawText: pdfText,
          questions,
        };
      }
    }

    // 3. Scanned PDF / Legacy DOC / Image OCR fallback
    const ocrKey = process.env.OCR_API_KEY;
    if (!ocrKey) {
      return {
        providerName: "manual_fallback",
        ocrSucceeded: false,
        notice:
          fileType === "pdf"
            ? "Tệp PDF là dạng ảnh scan (không có lớp text) và OCR_API_KEY chưa được cấu hình. File gốc vẫn được hiển thị trực tiếp bên cạnh để bạn đối chiếu và nhập câu hỏi."
            : `Định dạng .${fileType} cần OCR_API_KEY để tự động nhận diện chữ. Tệp gốc đã được lưu an toàn để bạn đối chiếu và soạn câu hỏi.`,
        rawText: "",
        questions: [],
      };
    }

    return {
      providerName: "external_ocr",
      ocrSucceeded: false,
      notice:
        "OCR_API_KEY đã được thiết lập nhưng chưa gắn endpoint OCR cụ thể. Hãy đối chiếu tệp gốc và rà soát câu hỏi thủ công.",
      rawText: "",
      questions: [],
    };
  }
}
