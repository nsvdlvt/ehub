import type { PassageType, QuestionType, RichTextDoc } from "@/types/database";

export type ExtractionMethod = "automatic" | "template";

export interface ExtractionTemplateConfig {
  questionHeadingPatterns?: string[];
  optionPatterns?: string[];
  numberingStyle?: "auto" | "numeric" | "roman_nested";
  sectionMarkers?: string[];
  passageHints?: string[];
  numberedBlankPatterns?: string[];
  formattingHints?: {
    answerColorEnabled?: boolean;
    answerColor?: string;
    answerColorSource?: "background" | "font";
    explanationHighlightEnabled?: boolean;
    explanationColor?: string;
    explanationColorSource?: "background" | "font";
    boldQuestions?: boolean;
  };
  layoutHints?: {
    multiColumnPdf?: boolean;
    optionsInTable?: boolean;
    inlineOptions?: boolean;
  };
}

export interface ExtractionTemplateRecord {
  id: string;
  name: string;
  description: string | null;
  configuration: ExtractionTemplateConfig;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRunStyle {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  colorHex?: string | null;
  highlight?: string | null;
  shading?: string | null;
  isMath?: boolean;
  fontSizePt?: number | null;
}

export interface DocumentImageAsset {
  fileName: string;
  mimeType: string;
  dataUrl: string;
}

export interface TableCellData {
  text: string;
  runs: DocumentRunStyle[];
}

export interface NormalizedDocumentBlock {
  kind: "paragraph" | "table";
  blockIndex?: number;
  pageNumber: number | null;
  rawText: string;
  runs: DocumentRunStyle[];
  images: DocumentImageAsset[];
  tableRows?: string[][];
  tableStyledRows?: TableCellData[][];
  styleName?: string | null;
  alignment?: "left" | "center" | "right" | "justify" | null;
  indentLeftTwips?: number | null;
  isListItem?: boolean;
  listLevel?: number | null;
  listId?: string;
  listType?: "orderedList" | "bulletList";
  fontSizePt?: number | null;
}

export interface ParsedReadingGroup {
  tempId: string;
  title: string;
  instructions: string | null;
  passageType: PassageType;
  passageContent: RichTextDoc;
  passageText: string;
  passageMedia: DocumentImageAsset[];
  expectedQuestionNumbers?: number[];
  vocabularyNotes?: string | null;
  vietnameseTranslation?: string | null;
  orderIndex: number;
  sourcePage: number | null;
  sourcePageEnd?: number | null;
}

export interface ParsedStructuredOption {
  id?: string;
  label: string;
  contentJson: RichTextDoc;
  contentText: string;
  isCorrect: boolean;
  detectedByHighlightOrColor?: boolean;
  detectionHint?: string | null;
}

export interface QuestionStatementItem {
  label: string;
  text: string;
}

export interface ParsedStructuredQuestion {
  tempId: string;
  questionNumber?: number;
  originalLabel?: string;
  sectionId?: number;
  displayOrder?: number;
  correctOptionIds?: string[];
  originalQuestionNumber?: number | null;
  blankReference?: string | null;
  paragraphReference?: string | null;
  questionType: QuestionType;
  readingGroupTempId?: string | null;
  promptJson: RichTextDoc;
  promptText: string;
  statements?: QuestionStatementItem[];
  sentenceOrdering?: boolean;
  points: number;
  options: ParsedStructuredOption[];
  detectedAnswerSource?: string | null;
  explanationContent: RichTextDoc | null;
  explanationText: string;
  explanationMedia: DocumentImageAsset[];
  explanationSource?: string | null;
  explanationConfidence?: "high" | "medium" | "low" | null;
  extractionStatus: "auto_extracted" | "needs_review" | "confirmed";
  extractionConfidence: "high" | "medium" | "low";
  confidenceScore?: number;
  sourceLocation?: {
    page: number | null;
    blockStart: number;
    blockEnd: number;
  };
  warnings: string[];
  sourcePage: number | null;
  rawOcrText: string;
}

export interface ImportSettingsInput {
  pdfPageStart?: number | null;
  pdfPageEnd?: number | null;
  detectOptions: boolean;
  enableOcr: boolean;
  extractImagesAndTables: boolean;
  detectMath: boolean;
  extractAnswerKeys: boolean;
  extractExplanations: boolean;
  detectReadingGroups: boolean;
  extractionMethod?: ExtractionMethod;
  templateId?: string | null;
}

export const DEFAULT_IMPORT_SETTINGS: ImportSettingsInput = {
  pdfPageStart: null,
  pdfPageEnd: null,
  detectOptions: true,
  enableOcr: true,
  extractImagesAndTables: true,
  detectMath: true,
  extractAnswerKeys: true,
  extractExplanations: true,
  detectReadingGroups: true,
  extractionMethod: "automatic",
  templateId: null,
};

export interface UnmatchedOptionSet {
  id: string;
  sourceHint: number | null;
  readingGroupTempId: string | null;
  options: ParsedStructuredOption[];
  sourcePage: number | null;
  rawText: string;
}

export interface UnclassifiedContentBlock {
  contentJson?: RichTextDoc;
  id: string;
  rawText: string;
  pageNumber: number | null;
  blockIndex: number;
  reason: string;
}

export interface DocumentOutlineNode {
  id: string;
  kind:
    | "section"
    | "reading_group"
    | "question"
    | "table"
    | "answer_section"
    | "supplementary";
  title: string;
  pageNumber: number | null;
  blockStart: number;
  blockEnd: number;
}

export interface ExtractionValidationSummary {
  totalQuestions: number;
  readingGroupsCount: number;
  orderingQuestionsCount: number;
  clozeQuestionsCount: number;
  missingOptionsCount: number;
  duplicateNumbers: number[];
  unmatchedOptionSetsCount: number;
  unclassifiedBlocksCount: number;
  lowConfidenceCount: number;
  warningsCount: number;
}

export interface StructuredExtractionOutput {
  readingGroups: ParsedReadingGroup[];
  questions: ParsedStructuredQuestion[];
  rawText: string;
  warnings: string[];
  unmatchedOptionSets?: UnmatchedOptionSet[];
  unclassifiedBlocks?: UnclassifiedContentBlock[];
  documentOutline?: DocumentOutlineNode[];
  validationSummary?: ExtractionValidationSummary;
  templateApplied?: {
    id: string | null;
    name: string | null;
    matched: boolean;
    fallbackTriggered: boolean;
    reason?: string | null;
  } | null;
  supplementaryNotes?: {
    vocabularyNotes: string[];
    translations: string[];
    teacherNotes: string[];
  };
}
