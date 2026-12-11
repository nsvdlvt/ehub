import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Vui lòng nhập địa chỉ email hợp lệ"),
  password: z.string().min(6, "Mật khẩu phải có ít nhất 6 ký tự"),
  rememberMe: z.boolean().optional(),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Họ và tên phải có ít nhất 2 ký tự").max(120),
    email: z.string().trim().email("Vui lòng nhập địa chỉ email hợp lệ"),
    password: z
      .string()
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
      .regex(/[A-Z]/, "Cần ít nhất một chữ cái viết hoa")
      .regex(/[0-9]/, "Cần ít nhất một chữ số"),
    confirmPassword: z.string(),
    schoolCode: z.string().trim().optional(),
    role: z.enum(["teacher", "student"]),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu xác nhận không khớp",
  });

export const onboardingSchema = z.object({
  fullName: z.string().trim().min(2, "Họ và tên phải có ít nhất 2 ký tự").max(120),
  schoolCode: z.string().trim().optional(),
  role: z.enum(["teacher", "student"]),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Vui lòng nhập địa chỉ email hợp lệ"),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
      .regex(/[A-Z]/, "Cần ít nhất một chữ cái viết hoa")
      .regex(/[0-9]/, "Cần ít nhất một chữ số"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu xác nhận không khớp",
  });

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6,10}$/, "Vui lòng nhập mã xác nhận gồm 6 đến 10 chữ số");

export const createClassSchema = z.object({
  name: z.string().trim().min(2, "Vui lòng nhập tên lớp học").max(100),
  code: z
    .string()
    .trim()
    .max(32)
    .optional()
    .refine((val) => !val || val.length >= 2, "Mã lớp phải có ít nhất 2 ký tự"),
  schoolYearId: z.string().uuid("Vui lòng chọn năm học hợp lệ"),
  gradeId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  room: z.string().trim().max(50).optional(),
  description: z.string().trim().max(500).optional(),
});

export const updateClassSettingsSchema = z.object({
  name: z.string().trim().min(2, "Vui lòng nhập tên lớp học").max(100).optional(),
  code: z.string().trim().min(2, "Vui lòng nhập mã lớp").max(32).optional(),
  schoolYearId: z.string().uuid("Vui lòng chọn năm học hợp lệ").optional(),
  gradeId: z.string().uuid().optional().nullable(),
  room: z.string().trim().max(50).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  allowSelfJoin: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const createExamSchema = z.object({
  title: z.string().trim().min(3, "Tiêu đề đề thi phải có ít nhất 3 ký tự").max(200),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(3000).optional(),
  classId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  gradeId: z.string().uuid().optional().nullable(),
  defaultDurationMinutes: z.coerce.number().int().min(1).max(480),
  questionBankTags: z.array(z.string().trim().min(1)).optional(),
});

export const questionOptionInputSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().default(""),
  content_json: z.record(z.string(), z.unknown()),
  content_text: z.string().default(""),
  match_target: z.string().nullable().optional(),
  is_correct: z.boolean().default(false),
  order_index: z.number().int().min(0),
});

export const questionInputSchema = z.object({
  id: z.string().uuid().optional(),
  question_type: z.enum([
    "single_choice",
    "multiple_choice",
    "true_false",
    "fill_in_blank",
    "short_answer",
    "matching",
    "ordering",
    "essay",
    "file_upload",
  ]),
  prompt_json: z.record(z.string(), z.unknown()),
  prompt_text: z.string().trim().min(1, "Nội dung câu hỏi không được để trống"),
  answer_key: z.record(z.string(), z.unknown()).optional(),
  explanation_json: z.record(z.string(), z.unknown()).optional().nullable(),
  points: z.coerce.number().min(0).max(1000),
  difficulty: z.enum(["easy", "medium", "hard", "expert"]),
  tags: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  options: z.array(questionOptionInputSchema).optional(),
});

export const questionBankItemSchema = z.object({
  folderId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  gradeId: z.string().uuid().optional().nullable(),
  chapter: z.string().trim().max(120).optional().nullable(),
  topic: z.string().trim().max(120).optional().nullable(),
  question_type: z.enum([
    "single_choice",
    "multiple_choice",
    "true_false",
    "fill_in_blank",
    "short_answer",
    "matching",
    "ordering",
    "essay",
    "file_upload",
  ]),
  prompt_json: z.record(z.string(), z.unknown()),
  prompt_text: z.string().trim().min(1, "Nội dung câu hỏi không được để trống"),
  options_json: z.array(questionOptionInputSchema).default([]),
  answer_key: z.record(z.string(), z.unknown()).default({}),
  explanation_json: z.record(z.string(), z.unknown()).optional().nullable(),
  media_json: z.array(z.record(z.string(), z.unknown())).default([]),
  points: z.coerce.number().min(0).max(1000).default(1),
  difficulty: z.enum(["easy", "medium", "hard", "expert"]).default("medium"),
  tags: z.array(z.string().trim()).default([]),
  is_favorite: z.boolean().default(false),
  changeSummary: z.string().trim().max(200).optional(),
});

export const questionFolderSchema = z.object({
  name: z.string().trim().min(1, "Vui lòng nhập tên thư mục").max(80),
  description: z.string().trim().max(240).optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  color: z.string().trim().max(24).default("#4f46e5"),
});

export const calendarEventSchema = z.object({
  title: z.string().trim().min(2, "Vui lòng nhập tiêu đề sự kiện").max(160),
  description: z.string().trim().max(1000).optional().nullable(),
  classId: z.string().uuid().optional().nullable(),
  eventType: z
    .enum(["personal", "exam", "deadline", "class_session", "reminder"])
    .default("personal"),
  startsAt: z.string().min(1, "Vui lòng chọn thời gian bắt đầu"),
  endsAt: z.string().optional().nullable(),
  allDay: z.boolean().default(false),
  color: z.string().trim().max(24).default("#4f46e5"),
});

export const assignmentFileInputSchema = z.object({
  storageBucket: z.string().min(1).default("assignment-files"),
  storagePath: z.string().min(1),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(200),
  fileSize: z.coerce.number().int().min(0),
  fileRole: z
    .enum(["original_document", "answer_key", "attachment", "import_source"])
    .default("original_document"),
});

export const createAssignmentSchema = z.object({
  classId: z.string().uuid("Vui lòng chọn lớp học").optional(),
  assignmentKind: z.enum(["assignment", "exam"]).default("assignment"),
  assignmentMode: z
    .enum(["interactive", "original_document", "mixed"])
    .default("interactive"),
  examId: z.string().uuid("Vui lòng chọn đề thi").optional().nullable(),
  title: z.string().trim().min(3, "Vui lòng nhập tiêu đề bài tập").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  instructions: z.string().trim().max(3000).optional(),
  startsAt: z.string().optional().nullable(),
  dueAt: z.string().optional().nullable(),
  isTimed: z.boolean().default(true),
  durationMinutes: z.coerce.number().int().min(1).max(480).default(45),
  maxAttempts: z.coerce.number().int().min(1).max(20).default(1),
  allowEarlySubmit: z.boolean().default(true),
  autoSubmitOnExpire: z.boolean().default(true),
  allowLateSubmission: z.boolean().default(false),
  allowResubmission: z.boolean().default(false),
  maxFiles: z.coerce.number().int().min(1).max(20).default(3),
  maxFileSizeMb: z.coerce.number().int().min(1).max(100).default(20),
  allowedFileTypes: z
    .array(z.string().trim().min(1))
    .default(["pdf", "docx", "doc", "pptx", "ppt", "xlsx", "xls", "png", "jpg", "jpeg"]),
  shuffleQuestions: z.boolean().default(false),
  shuffleOptions: z.boolean().default(false),
  resultVisibility: z
    .enum([
      "immediate_score_only",
      "immediate_with_answers",
      "after_deadline_score_only",
      "after_deadline_with_answers",
      "manual_release",
    ])
    .default("immediate_with_answers"),
  showFeedback: z.boolean().default(true),
  sourceImportId: z.string().uuid().optional().nullable(),
  questions: z.array(questionInputSchema).optional(),
  files: z.array(assignmentFileInputSchema).optional(),
  classIds: z.array(z.string().uuid()).default([]),
  studentIds: z.array(z.string().uuid()).default([]),
  publishImmediately: z.boolean().default(true),
});

export const saveAnswerSchema = z.object({
  questionId: z.string().uuid(),
  answerData: z.record(z.string(), z.unknown()),
  isFlagged: z.boolean().optional(),
});

export const gradeAnswerSchema = z.object({
  questionId: z.string().uuid().optional(),
  pointsAwarded: z.coerce.number().min(0).max(1000),
  feedback: z.string().trim().max(2000).optional(),
  overallFeedback: z.string().trim().max(3000).optional(),
});
