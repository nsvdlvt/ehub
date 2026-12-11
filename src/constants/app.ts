import type { DifficultyLevel, QuestionType, ResultVisibilityMode } from "@/types/database";

export const APP_NAME = "EHub";
export const APP_TAGLINE = "Nền tảng Giao bài & Thi trực tuyến Hiện đại";

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Trắc nghiệm (1 đáp án)",
  multiple_choice: "Trắc nghiệm (Nhiều đáp án)",
  true_false: "Đúng / Sai",
  fill_in_blank: "Điền vào chỗ trống",
  short_answer: "Trả lời ngắn",
  matching: "Ghép đôi",
  ordering: "Sắp xếp thứ tự",
  essay: "Tự luận",
  file_upload: "Nộp tệp đính kèm",
};

export const OBJECTIVE_QUESTION_TYPES: QuestionType[] = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "fill_in_blank",
  "matching",
  "ordering",
];

export const MANUAL_QUESTION_TYPES: QuestionType[] = [
  "short_answer",
  "essay",
  "file_upload",
];

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  easy: "Dễ",
  medium: "Trung bình",
  hard: "Khó",
  expert: "Vận dụng cao",
};

export const RESULT_VISIBILITY_LABELS: Record<ResultVisibilityMode, string> = {
  immediate_score_only: "Xem điểm ngay sau khi nộp",
  immediate_with_answers: "Xem điểm và đáp án ngay sau khi nộp",
  after_deadline_score_only: "Xem điểm sau hạn nộp",
  after_deadline_with_answers: "Xem điểm và đáp án sau hạn nộp",
  manual_release: "Giáo viên công bố thủ công",
};

export const PUBLIC_ROUTES = [
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/auth/callback",
  "/auth/confirm",
];
