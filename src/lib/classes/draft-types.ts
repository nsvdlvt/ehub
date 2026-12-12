import type { ScoreSettings } from "@/features/grading/rational";
import type {
  AssignmentDraftFileItem,
  CreationMode,
  DifficultyLevel,
  PassageType,
  QuestionType,
  ResultVisibilityMode,
  RichTextDoc,
} from "@/types/database";
import type { ImportSettingsInput } from "@/features/imports/document-types";
import type {
  ResultReleaseMode,
  ScoringMethod,
  StudentResultPermission,
} from "@/features/grading/exam-policies";

export interface DraftConfigJson {
  assignmentKind: "assignment" | "exam";
  startsAt: string | null;
  dueAt: string | null;
  isTimed: boolean;
  durationMinutes: number;
  maxAttempts: number;
  allowEarlySubmit: boolean;
  autoSubmitOnExpire: boolean;
  allowLateSubmission: boolean;
  allowResubmission: boolean;
  maxFiles: number;
  maxFileSizeMb: number;
  allowedFileTypes: string[];
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  groupShuffle?: Record<string, { questions?: boolean; options?: boolean }>;
  resultVisibility: ResultVisibilityMode;
  showFeedback: boolean;
  solutionVisibleToStudents: boolean;
  targetStudentIds: string[];
  scheduledPublishAt: string | null;
  // Part 3 Extended Settings
  passwordEnabled: boolean;
  passwordSet: boolean;
  passwordHash: string | null;
  preventAnswerReview: boolean;
  reviewPermissions?: Record<string,boolean>;
  studentResultPermission: StudentResultPermission;
  resultReleaseMode: ResultReleaseMode;
  resultReleaseAt: string | null;
  scoringMethod: ScoringMethod;
  audienceType: "all_class" | "selected_groups";
  targetGroupIds: string[];
  fullscreenMonitoring: boolean;
  monitoringThrottleSeconds: number;
}

export const DEFAULT_DRAFT_CONFIG: DraftConfigJson = {
  assignmentKind: "assignment",
  startsAt: null,
  dueAt: null,
  isTimed: true,
  durationMinutes: 45,
  maxAttempts: 1,
  allowEarlySubmit: true,
  autoSubmitOnExpire: true,
  allowLateSubmission: false,
  allowResubmission: false,
  maxFiles: 3,
  maxFileSizeMb: 20,
  allowedFileTypes: ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "jpg", "jpeg", "png"],
  shuffleQuestions: false,
  shuffleOptions: false,
  resultVisibility: "immediate_score_only",
  showFeedback: true,
  solutionVisibleToStudents: false,
  targetStudentIds: [],
  scheduledPublishAt: null,
  passwordEnabled: false,
  passwordSet: false,
  passwordHash: null,
  preventAnswerReview: false,
  studentResultPermission: "score_only",
  resultReleaseMode: "immediate",
  resultReleaseAt: null,
  scoringMethod: "highest",
  audienceType: "all_class",
  targetGroupIds: [],
  fullscreenMonitoring: false,
  monitoringThrottleSeconds: 30,
};

export interface DraftExtensionsJson {
  solutionFiles: AssignmentDraftFileItem[];
  solutionVideoUrl: string | null;
  audioFiles: AssignmentDraftFileItem[];
}

export const DEFAULT_DRAFT_EXTENSIONS: DraftExtensionsJson = {
  solutionFiles: [],
  solutionVideoUrl: null,
  audioFiles: [],
};

export interface HydratedDraftOption {
  id: string;
  label: string;
  contentJson: RichTextDoc;
  contentText: string;
  matchTarget?: string | null;
  isCorrect: boolean;
}

export interface HydratedDraftQuestion extends ScoreSettings {
  id: string;
  readingGroupId: string | null;
  questionType: QuestionType;
  orderIndex: number;
  originalQuestionNumber?: number | null;
  blankReference?: string | null;
  promptJson: RichTextDoc;
  promptText: string;
  points: number;
  difficulty: DifficultyLevel;
  options: HydratedDraftOption[];
  answerKey: Record<string, unknown>;
  detectedAnswerSource: string | null;
  explanationJson: RichTextDoc | null;
  explanationText: string;
  explanationMedia: Array<Record<string, unknown>>;
  explanationSource: string | null;
  explanationConfidence: string | null;
  teacherNotes: string | null;
  sourceFile: string | null;
  sourcePage: number | null;
  rawOcrText: string | null;
  extractionStatus: "auto_extracted" | "needs_review" | "confirmed";
  extractionConfidence: "high" | "medium" | "low";
  metadata: Record<string, unknown>;
}

export interface HydratedDraftReadingGroup {
  id: string;
  title: string;
  instructions: string | null;
  passageType: PassageType;
  passageContent: RichTextDoc;
  passageText: string;
  passageMedia: Array<Record<string, unknown>>;
  orderIndex: number;
  sourcePage: number | null;
}

export interface HydratedAssignmentDraft {
  id: string;
  schoolId: string;
  classId: string;
  teacherId: string;
  creationMode: CreationMode;
  title: string;
  description: string | null;
  instructions: string | null;
  sourceFile: AssignmentDraftFileItem | null;
  filesJson: AssignmentDraftFileItem[];
  solutionFile: AssignmentDraftFileItem | null;
  extensionsJson: DraftExtensionsJson;
  importSettings: ImportSettingsInput;
  extractionMeta: Record<string, unknown>;
  configJson: DraftConfigJson;
  publishedAssignmentId: string | null;
  status: "draft" | "published";
  createdAt: string;
  updatedAt: string;
  readingGroups: HydratedDraftReadingGroup[];
  questions: HydratedDraftQuestion[];
}

export interface DraftSummaryRow {
  id: string;
  title: string;
  creationMode: CreationMode;
  status: "draft" | "published";
  updatedAt: string;
  publishedAssignmentId: string | null;
  questionCount: number;
  fileCount: number;
}
