import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseDocxToBlocks } from "@/features/imports/docx-structured-parser";
import { parseTxtToBlocks } from "@/features/imports/txt-structured-parser";
import { analyzeStructuredDocument } from "@/features/imports/structured-analyzer";
import {
  DEFAULT_IMPORT_SETTINGS,
  type NormalizedDocumentBlock,
} from "@/features/imports/document-types";

async function buildMinimalDocxBuffer(params: {
  bodyXml: string;
  includeSampleImage?: boolean;
}): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?>
    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="xml" ContentType="application/xml"/>
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="png" ContentType="image/png"/>
    </Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
    </Relationships>`
  );

  if (params.includeSampleImage) {
    // 1x1 transparent PNG
    const tinyPngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    zip.file("word/media/image1.png", Buffer.from(tinyPngBase64, "base64"));
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
      </Relationships>`
    );
  } else {
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`
    );
  }

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
      <w:body>
        ${params.bodyXml}
      </w:body>
    </w:document>`
  );

  return zip.generateAsync({ type: "nodebuffer" });
}

describe("Structured DOCX + Reading Passage + Answer Key Extraction", () => {
  it("parses math OMML formulas, blue-colored correct answer, yellow explanation, images and tables from a real .docx", async () => {
    const buffer = await buildMinimalDocxBuffer({
      includeSampleImage: true,
      bodyXml: `
        <w:p>
          <w:r><w:t>Câu 1. Tính giá trị biểu thức </w:t></w:r>
          <m:oMath>
            <m:f><m:num><m:t>1</m:t></m:num><m:den><m:t>2</m:t></m:den></m:f>
          </m:oMath>
          <w:r><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></w:r>
        </w:p>
        <w:p><w:r><w:t>A. 0.25</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:color w:val="0000FF"/><w:b/></w:rPr><w:t>B. 0.5</w:t></w:r></w:p>
        <w:p><w:r><w:t>C. 1.5</w:t></w:r></w:p>
        <w:p><w:r><w:t>D. 2.0</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>Lời giải: Ta có 1/2 = 0.5 nên chọn B.</w:t></w:r></w:p>
        <w:p><w:r><w:t>Câu 2. Đọc bảng sau và chọn giá trị x:</w:t></w:r></w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Biến</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>x = 2</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
        <w:p><w:r><w:t>A. 1</w:t></w:r></w:p>
        <w:p><w:r><w:t>B. 2</w:t></w:r></w:p>
      `,
    });

    const blocks = await parseDocxToBlocks(buffer, {
      extractImagesAndTables: true,
      detectMath: true,
    });

    const result = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(result.questions.length).toBe(2);

    const q1 = result.questions[0];
    expect(q1.promptText).toContain("\\frac{1}{2}");
    expect(JSON.stringify(q1.promptJson)).toContain("data:image/png;base64,");
    expect(q1.options).toHaveLength(4);
    expect(q1.options.find((o) => o.label === "B")?.isCorrect).toBe(true);
    expect(q1.options.find((o) => o.label === "A")?.isCorrect).toBe(false);
    expect(q1.explanationText).toContain("0.5");

    // Unanswered Question 2 must NEVER guess an answer key
    const q2 = result.questions[1];
    expect(q2.options.some((o) => o.isCorrect)).toBe(false);
    expect(q2.extractionStatus).toBe("needs_review");
  });

  it("extracts trailing Answer Key table and flags conflicting answers without guessing", () => {
    const blocks: NormalizedDocumentBlock[] = [
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "Question 1. Capital of France?",
        runs: [{ text: "Question 1. Capital of France?" }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "A. Paris",
        runs: [{ text: "A. Paris", bold: true, underline: true }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "B. Lyon",
        runs: [{ text: "B. Lyon" }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "Q2: 5 + 5 = ?",
        runs: [{ text: "Q2: 5 + 5 = ?" }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "A. 8   B. 10   C. 12   D. 15",
        runs: [{ text: "A. 8   B. 10   C. 12   D. 15" }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 2,
        rawText: "BẢNG ĐÁP ÁN",
        runs: [{ text: "BẢNG ĐÁP ÁN", bold: true }],
        images: [],
      },
      {
        kind: "table",
        pageNumber: 2,
        rawText: "Câu 1 - B | Câu 2 - B",
        runs: [],
        images: [],
        tableRows: [
          ["Câu 1", "B"],
          ["Câu 2", "B"],
        ],
      },
    ];

    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(out.questions).toHaveLength(2);

    // Question 1 has formatting detection A vs trailing table B -> MUST flag conflict and keep unanswered
    const q1 = out.questions[0];
    expect(q1.extractionStatus).toBe("needs_review");
    expect(q1.warnings.some((w) => w.toLowerCase().includes("xung đột"))).toBe(true);
    expect(q1.options.some((o) => o.isCorrect)).toBe(false);

    // Question 2 gets clean answer B from trailing Answer Key table
    const q2 = out.questions[1];
    expect(q2.options).toHaveLength(4);
    expect(q2.options.find((o) => o.label === "B")?.isCorrect).toBe(true);
  });

  it("groups multi-page English Reading Passages and Cloze Tests cleanly without duplicating passage into each question", () => {
    const blocks: NormalizedDocumentBlock[] = [
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "Read the following passage and answer questions 1-3.",
        runs: [{ text: "Read the following passage and answer questions 1-3.", bold: true }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText:
          "Climate change has altered ocean temperatures across multiple continents over the past century. Scientists continue observing coral ecosystems.",
        runs: [
          {
            text: "Climate change has altered ocean temperatures across multiple continents over the past century. Scientists continue observing coral ecosystems.",
          },
        ],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 2,
        rawText:
          "In the second paragraph covering coastal cities across page boundaries, adaptive urban planning significantly mitigates seasonal flood risk.",
        runs: [
          {
            text: "In the second paragraph covering coastal cities across page boundaries, adaptive urban planning significantly mitigates seasonal flood risk.",
          },
        ],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 2,
        rawText: "Question 1. What is the main idea?",
        runs: [{ text: "Question 1. What is the main idea?" }],
        images: [],
      },
      { kind: "paragraph", pageNumber: 2, rawText: "A. Ocean ecosystems", runs: [{ text: "A. Ocean ecosystems" }], images: [] },
      { kind: "paragraph", pageNumber: 2, rawText: "B. Space travel", runs: [{ text: "B. Space travel" }], images: [] },
      {
        kind: "paragraph",
        pageNumber: 2,
        rawText: "Question 2. Which area benefits from adaptive planning?",
        runs: [{ text: "Question 2. Which area benefits from adaptive planning?" }],
        images: [],
      },
      { kind: "paragraph", pageNumber: 2, rawText: "A. Coastal cities", runs: [{ text: "A. Coastal cities" }], images: [] },
      { kind: "paragraph", pageNumber: 2, rawText: "B. Deserts", runs: [{ text: "B. Deserts" }], images: [] },
      {
        kind: "paragraph",
        pageNumber: 3,
        rawText: "Complete the passage below by choosing the best option (Cloze test).",
        runs: [{ text: "Complete the passage below by choosing the best option (Cloze test)." }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 3,
        rawText: "Students often enjoy collaborative science (3) ___ that connect theory with real communities.",
        runs: [{ text: "Students often enjoy collaborative science (3) ___ that connect theory with real communities." }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 3,
        rawText: "Question 3. Choose the word for blank (3):",
        runs: [{ text: "Question 3. Choose the word for blank (3):" }],
        images: [],
      },
      { kind: "paragraph", pageNumber: 3, rawText: "A. projects", runs: [{ text: "A. projects" }], images: [] },
      { kind: "paragraph", pageNumber: 3, rawText: "B. walls", runs: [{ text: "B. walls" }], images: [] },
    ];

    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(out.readingGroups).toHaveLength(2);
    expect(out.readingGroups[0].passageType).toBe("comprehension");
    expect(out.readingGroups[0].passageText).toContain("Climate change");
    expect(out.readingGroups[0].passageText).toContain("coastal cities");
    expect(out.readingGroups[1].passageType).toBe("cloze");

    expect(out.questions).toHaveLength(3);
    expect(out.questions[0].readingGroupTempId).toBe(out.readingGroups[0].tempId);
    expect(out.questions[1].readingGroupTempId).toBe(out.readingGroups[0].tempId);
    expect(out.questions[2].readingGroupTempId).toBe(out.readingGroups[1].tempId);

    // Ensure passage text was NOT duplicated inside question prompts
    expect(out.questions[0].promptText).not.toContain("Climate change");
    expect(out.questions[1].promptText).not.toContain("Climate change");
  });

  it("extracts TWITTER IN THE CITY cloze passage with blanks 63-70, detached options, vocabulary notes, translation, and trailing answer key", async () => {
    const buffer = await buildMinimalDocxBuffer({
      bodyXml: `
        <w:p><w:r><w:t>Read the following passage and mark the letter A, B, C, or D on your answer sheet to indicate the correct word or phrase that best fits each of the numbered blanks from 63 to 70.</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>TWITTER IN THE CITY</w:t></w:r></w:p>
        <w:p><w:r><w:t>Twitter in the City is a new service just launched in New York, which keeps people (63) ______ about the city’s latest trends, events and hotspots. Users can receive real-time updates (64) ______ their mobile phones whenever new exhibitions (65) ______ across different neighborhoods, making weekend planning (66) ______ than ever.</w:t></w:r></w:p>
        <w:p><w:r><w:t>Local cafes also join the platform to share (67) ______ menus and pop-up concerts (68) ______ attract thousands of residents. Critics note one potential (69) ______ of constant notifications, yet subscribers praise its (70) ______ usefulness.</w:t></w:r></w:p>

        <w:p><w:r><w:t>63. A. informational   B. informed   C. information   D. informative</w:t></w:r></w:p>
        <w:p><w:r><w:t>64. A. on   B. at   C. in   D. of</w:t></w:r></w:p>
        <w:p><w:r><w:t>65. A. open   B. opens   C. opened   D. opening</w:t></w:r></w:p>
        <w:p><w:r><w:t>66. A. easy   B. easier   C. easiest   D. easily</w:t></w:r></w:p>
        <w:p><w:r><w:t>67. A. daily   B. day   C. dated   D. days</w:t></w:r></w:p>
        <w:p><w:r><w:t>68. A. which   B. who   C. whom   D. whose</w:t></w:r></w:p>
        <w:p><w:r><w:t>69. A. downtown   B. downfall   C. downgrade   D. downside</w:t></w:r></w:p>
        <w:p><w:r><w:t>70. A. practice   B. practical   C. practically   D. practicing</w:t></w:r></w:p>

        <w:p><w:r><w:t>Vocabulary:</w:t></w:r></w:p>
        <w:p><w:r><w:t>- launch (v): ra mắt dịch vụ mới</w:t></w:r></w:p>
        <w:p><w:r><w:t>Dịch nghĩa:</w:t></w:r></w:p>
        <w:p><w:r><w:t>Twitter in the City là một dịch vụ mới ra mắt tại New York.</w:t></w:r></w:p>

        <w:p><w:r><w:t>ANSWER KEY</w:t></w:r></w:p>
        <w:p><w:r><w:t>63. B  64. A  65. A  66. B  67. A  68. A  69. D  70. B</w:t></w:r></w:p>
      `,
    });

    const blocks = await parseDocxToBlocks(buffer);
    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);

    // Must produce 1 Reading Group ("TWITTER IN THE CITY"), never saved as Question 1
    expect(out.readingGroups).toHaveLength(1);
    expect(out.readingGroups[0].title).toBe("TWITTER IN THE CITY");
    expect(out.readingGroups[0].passageType).toBe("cloze");
    expect(out.readingGroups[0].passageText).toContain("Twitter in the City is a new service");
    expect(out.readingGroups[0].expectedQuestionNumbers).toEqual([
      63, 64, 65, 66, 67, 68, 69, 70,
    ]);

    // Must produce 8 separate blank questions (63..70)
    expect(out.questions).toHaveLength(8);
    expect(out.questions.map((q) => q.originalQuestionNumber)).toEqual([
      63, 64, 65, 66, 67, 68, 69, 70,
    ]);
    for (const q of out.questions) {
      expect(q.readingGroupTempId).toBe(out.readingGroups[0].tempId);
      expect(q.options).toHaveLength(4);
      expect(q.promptText).not.toContain("Twitter in the City is a new service");
      expect(q.promptText).not.toContain("dịch vụ mới ra mắt");
    }

    // Verify specific blank options & trailing answer key association
    const q63 = out.questions[0];
    expect(q63.blankReference).toBe("(63)");
    expect(q63.options.map((o) => o.contentText)).toEqual([
      "informational",
      "informed",
      "information",
      "informative",
    ]);
    expect(q63.options.find((o) => o.label === "B")?.isCorrect).toBe(true);

    const q69 = out.questions[6];
    expect(q69.options.map((o) => o.contentText)).toEqual([
      "downtown",
      "downfall",
      "downgrade",
      "downside",
    ]);
    expect(q69.options.find((o) => o.label === "D")?.isCorrect).toBe(true);

    // Vocabulary and translations separated and never turned into questions
    expect(out.supplementaryNotes?.vocabularyNotes.join(" ")).toContain("launch (v)");
    expect(out.supplementaryNotes?.translations.join(" ")).toContain("New York");
  });

  it("associates detached unnumbered single-space option lines and table option grids with cloze blanks accurately", async () => {
    const buffer = await buildMinimalDocxBuffer({
      bodyXml: `
        <w:p><w:r><w:t>Read the text below and choose the best word for each blank.</w:t></w:r></w:p>
        <w:p><w:r><w:t>URBAN GARDENS</w:t></w:r></w:p>
        <w:p><w:r><w:t>Rooftop farming has (63) ______ popular in dense cities, providing (64) ______ produce and (65) ______ heat islands, while (66) ______ community bonds.</w:t></w:r></w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>63</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>A. grown</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:rPr><w:color w:val="0000FF"/></w:rPr><w:t>B. become</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>C. made</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>D. kept</w:t></w:r></w:p></w:tc>
          </w:tr>
          <w:tr>
            <w:tc><w:p><w:r><w:t>64</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>A. fresh</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>B. stale</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>C. old</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>D. dry</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
        <w:p><w:r><w:t>A. reducing B. rising C. building D. heating</w:t></w:r></w:p>
        <w:p><w:r><w:t>A. strengthening B. weak C. breaking D. leaving</w:t></w:r></w:p>
      `,
    });

    const blocks = await parseDocxToBlocks(buffer);
    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);

    expect(out.readingGroups).toHaveLength(1);
    expect(out.readingGroups[0].title).toBe("URBAN GARDENS");
    expect(out.questions).toHaveLength(4);
    expect(out.questions.map((q) => q.originalQuestionNumber)).toEqual([63, 64, 65, 66]);
    expect(out.questions[0].options.find((o) => o.label === "B")?.isCorrect).toBe(true);
    expect(out.questions[2].options.map((o) => o.contentText)).toEqual([
      "reducing",
      "rising",
      "building",
      "heating",
    ]);
    expect(out.questions[3].options.map((o) => o.contentText)).toEqual([
      "strengthening",
      "weak",
      "breaking",
      "leaving",
    ]);
  });

  it("flags ambiguous blank-option associations for teacher review instead of blindly guessing", () => {
    const blocks: NormalizedDocumentBlock[] = [
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "Read the following passage and fill in blanks 63 to 66.",
        runs: [{ text: "Read the following passage and fill in blanks 63 to 66." }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText:
          "Sensors measure (63) ______ air quality, track (64) ______ traffic, guide (65) ______ transit, and cut (66) ______ waste.",
        runs: [
          {
            text: "Sensors measure (63) ______ air quality, track (64) ______ traffic, guide (65) ______ transit, and cut (66) ______ waste.",
          },
        ],
        images: [],
      },
      // Only 2 unnumbered detached sets provided for 4 blanks -> ambiguous!
      {
        kind: "paragraph",
        pageNumber: 2,
        rawText: "A. local B. rural C. icy D. noisy",
        runs: [{ text: "A. local B. rural C. icy D. noisy" }],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 2,
        rawText: "A. smart B. slow C. hard D. tall",
        runs: [{ text: "A. smart B. slow C. hard D. tall" }],
        images: [],
      },
    ];

    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(out.readingGroups).toHaveLength(1);
    expect(out.questions).toHaveLength(4);
    expect(out.questions.every((q) => q.extractionStatus === "needs_review")).toBe(true);
    expect(out.questions.every((q) => q.options.length === 0)).toBe(true);
    expect(out.unmatchedOptionSets).toHaveLength(2);
    expect(out.warnings.length).toBeGreaterThan(0);
  });

  it("extracts Sentence Ordering (a..e statements + A..D sequence options) as ONE ordering question", () => {
    const sample = `
      Question 15. Mark the letter A, B, C, or D to indicate the best arrangement of utterances to make a meaningful letter.
      a. Secondly, volunteering helps students gain practical experience.
      b. Dear Sir or Madam,
      c. Finally, I am available for an interview next week.
      d. I am writing to apply for the summer volunteer position.
      e. First of all, I have strong communication skills.
      A. b - d - e - a - c
      B. b - e - d - a - c
      C. d - b - e - a - c
      D. b - d - a - e - c
    `;
    const blocks = parseTxtToBlocks(Buffer.from(sample, "utf8"));
    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);

    expect(out.questions).toHaveLength(1);
    const q = out.questions[0];
    expect(q.originalQuestionNumber).toBe(15);
    expect(q.questionType).toBe("ordering");
    expect(q.statements).toHaveLength(5);
    expect(q.statements?.map((s) => s.label)).toEqual(["a", "b", "c", "d", "e"]);
    expect(q.options).toHaveLength(4);
    expect(q.options[0].contentText).toBe("b - d - e - a - c");
  });

  it("extracts standalone table-based options and preserves unclassified non-reading paragraphs", () => {
    const blocks: NormalizedDocumentBlock[] = [
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText:
          "Lưu ý chung dành cho thí sinh trước giờ làm bài: Thí sinh cần kiểm tra kỹ thông tin cá nhân, số báo danh, phòng thi và không mang tài liệu vào phòng thi theo đúng quy chế hiện hành của nhà trường năm học 2026.",
        runs: [
          {
            text: "Lưu ý chung dành cho thí sinh trước giờ làm bài: Thí sinh cần kiểm tra kỹ thông tin cá nhân, số báo danh, phòng thi và không mang tài liệu vào phòng thi theo đúng quy chế hiện hành của nhà trường năm học 2026.",
          },
        ],
        images: [],
      },
      {
        kind: "paragraph",
        pageNumber: 1,
        rawText: "Q1. Chọn giá trị đúng của biểu thức 3^2 + 4^2:",
        runs: [{ text: "Q1. Chọn giá trị đúng của biểu thức 3^2 + 4^2:" }],
        images: [],
      },
      {
        kind: "table",
        pageNumber: 1,
        rawText: "A. 12 | B. 25\nC. 14 | D. 49",
        runs: [{ text: "A. 12 | B. 25\nC. 14 | D. 49" }],
        images: [],
        tableRows: [
          ["A. 12", "B. 25"],
          ["C. 14", "D. 49"],
        ],
      },
    ];

    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(out.readingGroups).toHaveLength(0);
    expect(out.unclassifiedBlocks).toHaveLength(1);
    expect(out.questions).toHaveLength(1);
    expect(out.questions[0].originalQuestionNumber).toBe(1);
    expect(out.questions[0].options).toHaveLength(4);
    expect(out.questions[0].options.map((o) => o.label)).toEqual(["A", "B", "C", "D"]);
  });

  it("applies custom template hints and falls back cleanly when template does not match", () => {
    const customDoc = `
      PHẦN ĐỌC HIỂU
      Bài 101: Chọn đáp án đúng nhất.
      A. Option 1   B. Option 2
    `;
    const blocks = parseTxtToBlocks(Buffer.from(customDoc, "utf8"));

    const matchedOut = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS, {
      id: "tpl-1",
      name: "Mẫu Bài {n}",
      configuration: {
        questionHeadingPatterns: ["Bài {n}:"],
        sectionMarkers: ["PHẦN ĐỌC HIỂU"],
      },
    });
    expect(matchedOut.questions).toHaveLength(1);
    expect(matchedOut.questions[0].originalQuestionNumber).toBe(101);
    expect(matchedOut.templateApplied?.matched).toBe(true);
    expect(matchedOut.templateApplied?.fallbackTriggered).toBe(false);

    // Now pass a mismatched template on standard "Question 1." document -> adaptive fallback
    const standardDoc = `
      Question 1. Capital of France?
      A. Paris
      B. London
    `;
    const stdBlocks = parseTxtToBlocks(Buffer.from(standardDoc, "utf8"));
    const fallbackOut = analyzeStructuredDocument(stdBlocks, DEFAULT_IMPORT_SETTINGS, {
      id: "tpl-2",
      name: "Mẫu Chuyên Biệt",
      configuration: {
        questionHeadingPatterns: ["Mục số {n} =>"],
      },
    });
    expect(fallbackOut.questions).toHaveLength(1);
    expect(fallbackOut.templateApplied?.fallbackTriggered).toBe(true);
    expect(fallbackOut.warnings.some((w) => w.includes("Mẫu Chuyên Biệt"))).toBe(true);
  });
});
