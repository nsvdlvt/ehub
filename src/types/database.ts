export type AppRole = "teacher" | "student" | "school_admin" | "super_admin";

export type ExamStatus = "draft" | "published" | "archived";

export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "true_false"
  | "fill_in_blank"
  | "short_answer"
  | "matching"
  | "ordering"
  | "essay"
  | "file_upload";

export type DifficultyLevel = "easy" | "medium" | "hard" | "expert";

export type ImportStatus =
  | "uploaded"
  | "processing"
  | "review_pending"
  | "completed"
  | "failed";

export type AssignmentStatus = "draft" | "published" | "closed" | "archived";

export type AssignmentMode =
  | "interactive"
  | "interactive_import"
  | "interactive_manual"
  | "original_document"
  | "mixed";

export type CreationMode =
  | "interactive_import"
  | "interactive_manual"
  | "original_document";

export type PassageType =
  | "comprehension"
  | "cloze"
  | "multi_text"
  | "advertisement"
  | "matching_headings";

export interface ReadingGroupRecord {
  id: string;
  school_id?: string;
  draft_id?: string | null;
  exam_version_id?: string | null;
  title: string;
  instructions: string | null;
  passage_content: RichTextDoc;
  passage_text: string;
  passage_media: Array<Record<string, unknown>>;
  passage_type: PassageType;
  order_index: number;
  source_page?: number | null;
}

export interface AssignmentDraftFileItem {
  id: string;
  storageBucket: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  signedUrl?: string | null;
  readingGroupId?: string | null;
  fileRole:
    | "original_document"
    | "supporting_attachment"
    | "solution_file"
    | "listening_audio"
    | "import_source";
}

export interface AssignmentFileRecord {
  id: string;
  school_id: string;
  assignment_id: string;
  uploaded_by: string;
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  file_role:
    | "original_document"
    | "supporting_attachment"
    | "solution_file"
    | "listening_audio"
    | "answer_key"
    | "attachment"
    | "import_source";
  created_at: string;
}

export interface SubmissionFileRecord {
  id: string;
  school_id: string;
  attempt_id: string;
  assignment_id: string;
  student_id: string;
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export type ResultVisibilityMode =
  | "immediate_score_only"
  | "immediate_with_answers"
  | "after_deadline_score_only"
  | "after_deadline_with_answers"
  | "manual_release";

export type AttemptStatus =
  | "in_progress"
  | "submitted"
  | "auto_submitted"
  | "graded";

export interface School {
  id: string;
  name: string;
  slug: string;
  code: string;
  teacher_join_code: string;
  student_join_code: string;
  domain: string | null;
  timezone: string;
  logo_url: string | null;
  is_active: boolean;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  language?: "en" | "vi";
  notifications?: {
    email_assignments?: boolean;
    email_grades?: boolean;
    in_app_reminders?: boolean;
    announcements?: boolean;
  };
  teaching?: {
    department?: string;
    office_hours?: string;
    specialty_subjects?: string[];
  };
  [key: string]: unknown;
}

export interface Profile {
  id: string;
  school_id: string | null;
  email: string;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  student_code: string | null;
  teacher_code: string | null;
  bio: string | null;
  onboarding_completed: boolean;
  is_active: boolean;
  preferences: UserPreferences;
  created_at: string;
  updated_at: string;
}

export interface UserRoleRow {
  id: string;
  user_id: string;
  school_id: string;
  role: AppRole;
  granted_by: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedUserContext {
  id: string;
  email: string;
  schoolId: string | null;
  school: Pick<School, "id" | "name" | "slug" | "code" | "timezone"> | null;
  profile: Profile | null;
  roles: AppRole[];
  onboardingCompleted: boolean;
}

export interface RichTextDoc {
  type: string;
  content?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface QuestionOption {
  id: string;
  school_id: string;
  question_id: string;
  label: string;
  content_json: RichTextDoc;
  content_text: string;
  match_target: string | null;
  is_correct?: boolean;
  order_index: number;
}

export interface QuestionMedia {
  id: string;
  school_id: string;
  question_id: string;
  media_type: "image" | "audio" | "attachment";
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  caption: string | null;
  order_index: number;
}

export interface Question {
  id: string;
  school_id: string;
  exam_id: string;
  exam_version_id: string;
  question_type: QuestionType;
  order_index: number;
  prompt_json: RichTextDoc;
  prompt_text: string;
  answer_key?: Record<string, unknown>;
  explanation_json?: RichTextDoc | null;
  points: number;
  difficulty: DifficultyLevel;
  tags: string[];
  metadata: Record<string, unknown>;
  options?: QuestionOption[];
  media?: QuestionMedia[];
}

export interface QuestionFolder {
  id: string;
  school_id: string;
  owner_id: string;
  parent_id: string | null;
  subject_id: string | null;
  name: string;
  description: string | null;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface QuestionBankOption {
  label: string;
  content_json: RichTextDoc;
  content_text: string;
  match_target: string | null;
  is_correct: boolean;
  order_index: number;
}

export interface QuestionBankItem {
  id: string;
  school_id: string;
  owner_id: string;
  folder_id: string | null;
  subject_id: string | null;
  grade_id: string | null;
  chapter: string | null;
  topic: string | null;
  question_type: QuestionType;
  prompt_json: RichTextDoc;
  prompt_text: string;
  options_json: QuestionBankOption[];
  answer_key: Record<string, unknown>;
  explanation_json: RichTextDoc | null;
  media_json: Array<Record<string, unknown>>;
  points: number;
  difficulty: DifficultyLevel;
  tags: string[];
  is_favorite: boolean;
  source_question_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface QuestionBankRevision {
  id: string;
  school_id: string;
  question_bank_item_id: string;
  editor_id: string | null;
  revision_number: number;
  change_summary: string;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface ClassAnnouncement {
  id: string;
  school_id: string;
  class_id: string;
  author_id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClassMaterial {
  id: string;
  school_id: string;
  class_id: string;
  uploaded_by: string;
  title: string;
  description: string | null;
  material_type: "file" | "link";
  storage_bucket: string | null;
  storage_path: string | null;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  external_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentTeacherNote {
  id: string;
  school_id: string;
  class_id: string;
  student_id: string;
  teacher_id: string;
  note: string;
  is_shared_with_student: boolean;
  created_at: string;
  updated_at: string;
}

export type CalendarEventType =
  | "personal"
  | "exam"
  | "deadline"
  | "class_session"
  | "reminder";

export interface CalendarEvent {
  id: string;
  school_id: string;
  user_id: string;
  class_id: string | null;
  title: string;
  description: string | null;
  event_type: CalendarEventType;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface SanitizedStudentOption {
  id: string;
  label: string;
  content_json: RichTextDoc;
  content_text: string;
  match_target: string | null;
  order_index: number;
}

export interface SanitizedStudentQuestion {
  id: string;
  question_type: QuestionType;
  order_index: number;
  prompt_json: RichTextDoc;
  prompt_text: string;
  points: number;
  difficulty: DifficultyLevel;
  reading_group_id?: string | null;
  reading_group?: ReadingGroupRecord | null;
  metadata: Record<string, unknown>;
  media: Array<Pick<QuestionMedia, "id" | "media_type" | "storage_bucket" | "storage_path" | "file_name" | "caption">>;
  options: SanitizedStudentOption[];
}

export interface StudentAnswerPayload {
  selected_option_id?: string;
  selected_option_ids?: string[];
  boolean_value?: boolean;
  text_value?: string;
  blanks?: string[];
  matching_pairs?: Record<string, string>;
  ordered_option_ids?: string[];
  file_path?: string;
  file_name?: string;
}
