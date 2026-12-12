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
  stylesXml?: string;
}): Promise<Buffer> {
  const zip = new JSZip();
  if (params.stylesXml) zip.file("word/styles.xml", params.stylesXml);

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
  it("parses math OMML formulas, blue-highlighted correct answer, yellow explanation, images and tables from a real .docx", async () => {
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
        <w:p><w:r><w:rPr><w:shd w:fill="0000FF"/><w:b/></w:rPr><w:t>B. 0.5</w:t></w:r></w:p>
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
        runs: [{ text: "A. Paris", highlight: "blue" }],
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

    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS, {
      id: "explicit-key", name: "Authored answer key", configuration: {},
    });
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
    const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS, {
      id: "explicit-key", name: "Authored answer key", configuration: {},
    });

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

  it("associates numbered table rows and preserves unnumbered sets for review", async () => {
    const buffer = await buildMinimalDocxBuffer({
      bodyXml: `
        <w:p><w:r><w:t>Read the text below and choose the best word for each blank.</w:t></w:r></w:p>
        <w:p><w:r><w:t>URBAN GARDENS</w:t></w:r></w:p>
        <w:p><w:r><w:t>Rooftop farming has (63) ______ popular in dense cities, providing (64) ______ produce and (65) ______ heat islands, while (66) ______ community bonds.</w:t></w:r></w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>63</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>A. grown</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:rPr><w:shd w:fill="0000FF"/></w:rPr><w:t>B. become</w:t></w:r></w:p></w:tc>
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
    expect(out.questions.map((q) => q.originalQuestionNumber)).toEqual([63, 64]);
    expect(out.questions[0].options.find((o) => o.label === "B")?.isCorrect).toBe(true);
    expect(out.warnings.filter((warning) => warning.startsWith("UNMATCHED_BLANK"))).toHaveLength(2);
    expect(out.unmatchedOptionSets?.map((set) => set.options[0].contentText)).toEqual(["reducing", "strengthening"]);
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
    expect(out.questions).toHaveLength(0);
    expect(out.warnings.filter((warning) => warning.startsWith("UNMATCHED_BLANK"))).toHaveLength(4);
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
    expect(q.questionType).toBe("single_choice");
    expect(q.sentenceOrdering).toBe(true);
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

describe("Source-preserving extraction regressions", () => {
  it("keeps original labels, sequential display order, and run-level highlight boundaries in a DOCX", async () => {
    const buffer = await buildMinimalDocxBuffer({
      bodyXml: `
        <w:p><w:r><w:t>Questions 1042–1044 refer to the following advertisement.</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>COMMUNITY GARDEN</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:highlight w:val="blue"/></w:rPr><w:t>Join us (1042) ____ weekends and bring (1043) [blank].</w:t></w:r></w:p>
        <w:p>
          <w:r><w:t xml:space="preserve">Question 1042: A. on </w:t></w:r>
          <w:r><w:rPr><w:highlight w:val="blue"/></w:rPr><w:t>B</w:t></w:r>
          <w:r><w:t xml:space="preserve">. at C. for D. in</w:t></w:r>
        </w:p>
        <w:p><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>Teacher explanation</w:t></w:r></w:p>
        <w:p><w:r><w:br w:type="page"/><w:t>Additional context.</w:t></w:r></w:p>
        <w:p>
          <w:r><w:t xml:space="preserve">Câu 1044: </w:t></w:r>
          <w:r><w:rPr><w:b/></w:rPr><w:t>Chọn phương án đúng.</w:t></w:r>
          <w:r><w:t xml:space="preserve"> A. here B. </w:t></w:r>
          <w:r><w:rPr><w:shd w:fill="0000FF"/></w:rPr><w:t>there</w:t></w:r>
        </w:p>`,
    });
    const out = analyzeStructuredDocument(await parseDocxToBlocks(buffer), DEFAULT_IMPORT_SETTINGS);
    expect(out.questions.map((q) => [q.displayOrder, q.originalQuestionNumber, q.originalLabel, q.promptText]))
      .toEqual([[1, 1042, "Question 1042", "Question 1042"], [2, 1044, "Câu 1044", "Chọn phương án đúng."]]);
    expect(out.readingGroups).toHaveLength(1);
    expect(out.questions[0].readingGroupTempId).toBe(out.readingGroups[0].tempId);
    expect(out.questions[0].blankReference).toBe("(1042)");
    expect(out.warnings.some((warning) => warning.includes("UNMATCHED_BLANK") && warning.includes("1043"))).toBe(true);
    expect(out.questions[0].explanationText).toBe("Teacher explanation\nAdditional context.");
    expect(out.questions[1].explanationText).toBe("");
    for (const question of out.questions) {
      expect(question.correctOptionIds).toEqual([question.options[1].id]);
      expect(JSON.stringify(question.promptJson)).not.toContain("A. ");
    }
    expect(JSON.stringify(out.questions[1].promptJson)).toContain('"type":"bold"');
  });

  it("rejects multiple marks on a single-choice question and ignores font color by default", () => {
    const lines = [
      ["Q12: Pick one.", {}],
      ["A. Red", { highlight: "blue" }],
      ["B. Blue", { shading: "#0000FF" }],
      ["C. Green", { colorHex: "0000FF" }],
      ["Section B", {}],
      ["Q12: Write an essay about school.", {}],
    ] as const;
    const blocks: NormalizedDocumentBlock[] = lines.map(([rawText, style]) => ({
      kind: "paragraph", pageNumber: 1, rawText, images: [], runs: [{ text: rawText, ...style }],
    }));
    const result = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0].correctOptionIds).toEqual([]);
    expect(result.questions[0].warnings.join(" ")).toContain("MULTIPLE_CORRECT_ANSWERS");
    expect(result.questions[0].options[2].detectedByHighlightOrColor).toBe(false);
    expect(result.questions[1].questionType).toBe("essay");
    expect(result.validationSummary?.duplicateNumbers).toEqual([]);
  });

  it("uses blue option runs without promoting a trailing blue paragraph to an answer", () => {
    const paragraph = (...runs: NormalizedDocumentBlock["runs"]): NormalizedDocumentBlock => ({
      kind: "paragraph", pageNumber: 1, rawText: runs.map((run) => run.text).join(""), images: [], runs,
    });
    const result = analyzeStructuredDocument([
      paragraph({ text: "Question 1: Choose a sign." }),
      paragraph({ text: "A. plus" }),
      paragraph({ text: "B. " }, { text: "÷", highlight: "blue" }),
      paragraph({ text: "Question 2: Choose a word.", highlight: "blue" }),
      paragraph({ text: "A. Alpha" }),
      paragraph({ text: "B. Beta" }),
      paragraph({ text: "Teacher note in blue.", highlight: "blue" }),
      paragraph({ text: "Question 3: Pick one. " }, { text: "A.", highlight: "blue" }, { text: " One B. Two" }),
    ], DEFAULT_IMPORT_SETTINGS);

    const [symbol, missing, label] = result.questions;
    expect(symbol.correctOptionIds).toEqual([symbol.options[1].id]);
    expect(missing.correctOptionIds).toEqual([]);
    expect(missing.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/^MISSING_CORRECT_ANSWER/)]));
    expect(label.correctOptionIds).toEqual([label.options[0].id]);
  });
});
it("uses inherited Word backgrounds and preserves mixed explanation blocks across review boundaries", async () => {
  const buffer = await buildMinimalDocxBuffer({
    includeSampleImage: true,
    stylesXml: `
      <w:styles>
        <w:style w:type="character" w:styleId="BlueBase"><w:rPr><w:highlight w:val="darkBlue"/></w:rPr></w:style>
        <w:style w:type="character" w:styleId="Answer"><w:basedOn w:val="BlueBase"/></w:style>
        <w:style w:type="paragraph" w:styleId="Explanation"><w:pPr><w:shd w:fill="FFF2CC"/></w:pPr></w:style>
      </w:styles>`,
    bodyXml: `
      <w:p><w:r><w:t>Shared Content 1</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:highlight w:val="blue"/></w:rPr><w:t>Blue highlights in the passage.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Question 31: Select all correct options.</w:t></w:r></w:p>
      <w:p><w:r><w:t>A. </w:t></w:r><w:r><w:rPr><w:rStyle w:val="Answer"/></w:rPr><w:t>First</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>B. Yellow option</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:shd w:fill="0070C0"/></w:rPr><w:t>C. Third</w:t></w:r></w:p>
      <w:p><w:pPr><w:pStyle w:val="Explanation"/></w:pPr><w:r><w:t>Vocabulary: first means earliest.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Translation: additional comment.</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>1. Example?</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Solution table</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
      <w:p><w:r><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></w:r></w:p>
      <w:p><w:r><w:t>Question 32: Pick an option.</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:rStyle w:val="Answer"/><w:highlight w:val="none"/><w:color w:val="0000FF"/></w:rPr><w:t>A. Font only</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>B. Yellow option</w:t></w:r></w:p>
      <w:p><w:r><w:t>Answer: A</w:t></w:r></w:p>`,
  });
  const out = analyzeStructuredDocument(await parseDocxToBlocks(buffer), DEFAULT_IMPORT_SETTINGS);
  expect(out.questions.map((q) => q.originalQuestionNumber)).toEqual([31, 32]);
  expect(out.readingGroups).toHaveLength(1);
  const [first, second] = out.questions;
  expect(first.readingGroupTempId).toBe(out.readingGroups[0].tempId);
  expect(second.readingGroupTempId).toBe(first.readingGroupTempId);
  expect(first.questionType).toBe("multiple_choice");
  expect(first.correctOptionIds).toEqual([first.options[0].id, first.options[2].id]);
  expect(first.explanationText).toBe("Vocabulary: first means earliest.\nTranslation: additional comment.\n1. Example?\nSolution table");
  expect(first.explanationContent?.content?.map((node) => node.type))
    .toEqual(["paragraph", "paragraph", "bulletList", "table", "image"]);
  expect(second.explanationText).toBe("");
  expect(second.correctOptionIds).toEqual([]);
  expect(second.warnings.some((message) => message.startsWith("MISSING_CORRECT_ANSWER"))).toBe(true);

  const { EHubDocumentImportProvider } = await import("@/features/imports/ocr-provider");
  const legacy = await new EHubDocumentImportProvider().process(buffer, "docx", "highlights.docx");
  expect(legacy.questions[0].options.filter((option) => option.is_correct).map((option) => option.label))
    .toEqual(["A", "C"]);
  expect(legacy.questions[0].explanation_json).toEqual(first.explanationContent);
  expect(legacy.questions[1].hasDetectedAnswer).toBe(false);
});

function buildTextPdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 50 750 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

it("extracts a PDF text layer and warns that it does not provide reliable background colors", async () => {
  const { EHubDocumentImportProvider } = await import("@/features/imports/ocr-provider");
  const result = await new EHubDocumentImportProvider().processStructured(
    buildTextPdf("Question 81: Pick one. A. Alpha B. Beta"),
    "pdf",
    "sample.pdf",
    DEFAULT_IMPORT_SETTINGS,
  );
  expect(result.providerName).toBe("pdfjs_structured");
  expect(result.extraction.questions[0].promptText).toBe("Pick one.");
  expect(result.extraction.questions[0].correctOptionIds).toEqual([]);
  expect(result.extraction.warnings.some((warning) => warning.startsWith("UNSUPPORTED_FORMATTING"))).toBe(true);
}, 20_000);

it("resolves a template-specific blank and configured font-color answer through the same analyzer", () => {
  const raw = [
    "Read the following passage.",
    "Fill the space <gap-504> with the right word.",
    "Question 504. A. chalk",
    "B. pencil",
    "Teacher explanation",
  ];
  const blocks = raw.map((rawText, index): NormalizedDocumentBlock => ({
    kind: "paragraph",
    pageNumber: 1,
    rawText,
    runs: [{ text: rawText, colorHex: index === 3 ? "C04020" : null, highlight: index === 4 ? "green" : null }],
    images: [],
  }));
  const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS, {
    id: "custom",
    name: "Custom template",
    configuration: {
      numberedBlankPatterns: ["<gap-{n}>"],
      formattingHints: {
        answerColor: "#C04020",
        answerColorSource: "font",
        explanationColor: "green",
      },
    },
  });
  expect(out.readingGroups[0].expectedQuestionNumbers).toEqual([504]);
  expect(out.questions[0].blankReference).toBe("(504)");
  expect(out.questions[0].options[1].isCorrect).toBe(true);
  expect(out.questions[0].explanationText).toBe("Teacher explanation");
});

it("ends a yellow explanation at a new passage and keeps wrapped options with their question", () => {
  const lines: Array<[string, string?]> = [
    ["Questions 67–68 refer to the following text."],
    ["Sign up at (67) ___ or contact us at (68) ___."],
    ["Question 67: A. noon B. night"],
    ["C. the end of"],
    ["the day"],
    ["D. dusk"],
    ["One explanation for Question 67.", "yellow"],
    ["GARDEN MEMBERSHIP"],
    ["Volunteers (67) ___ tools and flowers."],
    ["Question 67: A. bring B. sell"],
  ];
  const blocks = lines.map(([rawText, highlight], index): NormalizedDocumentBlock => ({
    kind: "paragraph",
    pageNumber: index >= 7 ? 2 : 1,
    rawText,
    runs: [{ text: rawText, highlight }],
    images: [],
  }));
  const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
  expect(out.questions.map((q) => q.displayOrder)).toEqual([1, 2]);
  expect(out.questions.map((q) => q.originalQuestionNumber)).toEqual([67, 67]);
  expect(out.questions[0].options[2].contentText).toBe("the end of\nthe day");
  expect(out.questions[0].explanationText).toBe("One explanation for Question 67.");
  expect(out.readingGroups.map((group) => group.expectedQuestionNumbers)).toEqual([[67, 68], [67]]);
  expect(out.questions.map((q) => q.readingGroupTempId)).toEqual(out.readingGroups.map((group) => group.tempId));
  expect(out.validationSummary?.duplicateNumbers).toEqual([]);
});

it("splits compact option rows starting at an intermediate label", () => {
  const blocks = ["Question 31: Pick one.", "A. noon", "B. night C. afternoon D. dusk"]
    .map((rawText): NormalizedDocumentBlock => ({
      kind: "paragraph",
      pageNumber: 1,
      rawText,
      runs: [{ text: rawText }],
      images: [],
    }));
  const out = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
  expect(out.questions[0].options.map((option) => option.contentText))
    .toEqual(["noon", "night", "afternoon", "dusk"]);
});

describe("Spec Section 127 adaptive extraction regression suite", () => {
  it("preserves original numbers > 1, continuous 1..N display order, group boundaries, blue correct answer, and multi-line yellow explanation", () => {
    const blocks = [
      {
        kind: "paragraph" as const,
        blockIndex: 0,
        pageNumber: 1,
        rawText: "Read the following advertisement and mark the letter A, B, C or D on your answer sheet to indicate the option that best fits each of the numbered blanks from 33 to 34.",
        runs: [{ text: "Read the following advertisement and mark the letter A, B, C or D on your answer sheet to indicate the option that best fits each of the numbered blanks from 33 to 34." }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 1,
        pageNumber: 1,
        rawText: "INTRODUCING THE IPHONE 16 - THE FUTURE OF MOBILE TECHNOLOGY!",
        runs: [{ text: "INTRODUCING THE IPHONE 16 - THE FUTURE OF MOBILE TECHNOLOGY!", bold: true }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 2,
        pageNumber: 1,
        rawText: "The iPhone 16 is here, (33) ______ a new standard in performance and (34) ______ design.",
        runs: [{ text: "The iPhone 16 is here, (33) ______ a new standard in performance and (34) ______ design." }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 3,
        pageNumber: 1,
        rawText: "Question 33: A. doing B. setting C. changing D. taking",
        runs: [
          { text: "Question 33: A. doing " },
          { text: "B. set", highlight: "blue" },
          { text: "ting", highlight: "blue" },
          { text: " C. changing D. taking" },
        ],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 4,
        pageNumber: 1,
        rawText: "- do (v): làm",
        runs: [{ text: "- do (v): làm", highlight: "yellow" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 5,
        pageNumber: 2,
        rawText: "- set (v): đặt ra, thiết lập",
        runs: [{ text: "- set (v): đặt ra, thiết lập", highlight: "yellow" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 6,
        pageNumber: 2,
        rawText: "Question 34: A. sleek B. dull C. old D. heavy",
        runs: [
          { text: "Question 34: " },
          { text: "A. sleek", shading: "#00B0F0" },
          { text: " B. dull C. old D. heavy" },
        ],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 7,
        pageNumber: 2,
        rawText: "Read the following passage and answer Question 35.",
        runs: [{ text: "Read the following passage and answer Question 35." }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 8,
        pageNumber: 2,
        rawText: "Solar energy is becoming cheaper every year around the world.",
        runs: [{ text: "Solar energy is becoming cheaper every year around the world." }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 9,
        pageNumber: 2,
        rawText: "Question 35: What is the main idea of the passage?",
        runs: [{ text: "Question 35: What is the main idea of the passage?" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 10,
        pageNumber: 2,
        rawText: "A. Solar costs are falling",
        runs: [{ text: "A. Solar costs are falling", highlight: "cyan" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 11,
        pageNumber: 2,
        rawText: "B. Solar is expensive",
        runs: [{ text: "B. Solar is expensive" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 12,
        pageNumber: 2,
        rawText: "C. Wind is better",
        runs: [{ text: "C. Wind is better" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 13,
        pageNumber: 2,
        rawText: "D. Fossil fuels dominate",
        runs: [{ text: "D. Fossil fuels dominate" }],
        images: [],
      },
    ];

    const result = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(result.questions.length).toBe(3);
    expect(result.readingGroups.length).toBe(2);

    // Continuous UI order while preserving original numbers 33..35 and Reading Group boundaries
    expect(result.questions[0].promptText).toContain("33");
    expect(result.questions[1].promptText).toContain("34");
    expect(result.questions[2].promptText).toBe("What is the main idea of the passage?");
    expect(result.questions[2].originalLabel).toBe("Question 35");
    expect(result.questions[0].readingGroupTempId).toBe(result.questions[1].readingGroupTempId);
    expect(result.questions[2].readingGroupTempId).not.toBe(result.questions[0].readingGroupTempId);

    // Blue multi-run correct answer & multi-page yellow explanation
    expect(result.questions[0].options.find((o) => o.isCorrect)?.label).toBe("B");
    expect(result.questions[0].explanationText).toContain("do (v)");
    expect(result.questions[0].explanationText).toContain("set (v)");
    expect(result.questions[0].explanationSource).toBe("background_highlight");

    // Blue cell/run shading
    expect(result.questions[1].options.find((o) => o.isCorrect)?.label).toBe("A");
    expect(result.questions[2].options.find((o) => o.isCorrect)?.label).toBe("A");
  });

  it("flags multiple blue-highlighted options in a single-choice question instead of guessing", () => {
    const blocks = [
      {
        kind: "paragraph" as const,
        blockIndex: 0,
        pageNumber: 1,
        rawText: "Question 1: Pick the best choice.",
        runs: [{ text: "Question 1: Pick the best choice." }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 1,
        pageNumber: 1,
        rawText: "A. First",
        runs: [{ text: "A. First", highlight: "blue" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 2,
        pageNumber: 1,
        rawText: "B. Second",
        runs: [{ text: "B. Second", highlight: "blue" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 3,
        pageNumber: 1,
        rawText: "C. Third",
        runs: [{ text: "C. Third" }],
        images: [],
      },
      {
        kind: "paragraph" as const,
        blockIndex: 4,
        pageNumber: 1,
        rawText: "D. Fourth",
        runs: [{ text: "D. Fourth" }],
        images: [],
      },
    ];

    const result = analyzeStructuredDocument(blocks, DEFAULT_IMPORT_SETTINGS);
    expect(result.questions.length).toBe(1);
    expect(result.questions[0].extractionConfidence).not.toBe("high");
  });
});
