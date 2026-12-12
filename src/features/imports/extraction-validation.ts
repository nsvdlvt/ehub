import type {
  ExtractionValidationSummary,
  StructuredExtractionOutput,
} from "@/features/imports/document-types";

type ValidationInput = Pick<StructuredExtractionOutput,
  "questions" | "readingGroups" | "warnings" | "unmatchedOptionSets" | "unclassifiedBlocks"
> & { duplicateNumbers: number[] };

export function summarizeExtractionValidation(input: ValidationInput): ExtractionValidationSummary {
  const { questions, readingGroups, warnings } = input;
  const requiresOptions = new Set(["single_choice", "multiple_choice", "ordering", "true_false"]);
  return {
    totalQuestions: questions.length,
    readingGroupsCount: readingGroups.length,
    orderingQuestionsCount: questions.filter((q) => q.sentenceOrdering || q.questionType === "ordering").length,
    clozeQuestionsCount: questions.filter((q) => Boolean(q.blankReference)).length,
    missingOptionsCount: questions.filter(
      (q) => requiresOptions.has(q.questionType) && q.options.length < 2
    ).length,
    duplicateNumbers: input.duplicateNumbers,
    unmatchedOptionSetsCount: input.unmatchedOptionSets?.length ?? 0,
    unclassifiedBlocksCount: input.unclassifiedBlocks?.length ?? 0,
    lowConfidenceCount: questions.filter((q) => q.extractionConfidence === "low").length,
    warningsCount: warnings.length + questions.reduce((sum, q) => sum + q.warnings.length, 0),
  };
}
