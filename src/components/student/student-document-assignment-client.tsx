"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  FileUp,
  Loader2,
  PlayCircle,
  Send,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CountdownTimer } from "@/components/exam/countdown-timer";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { ExamQuestion } from "@/components/exam/exam-question";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import type {
  AssignmentMode,
  SanitizedStudentQuestion,
  StudentAnswerPayload,
} from "@/types/database";
import { toast } from "sonner";

export interface StudentAssignmentDocumentFile {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  signedUrl: string;
}

export interface StudentUploadedSubmissionFile {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  signedUrl?: string | null;
  createdAt: string;
}

export interface StudentAttemptSummary {
  id: string;
  attempt_number: number;
  status: string;
  total_score: number|null;
  max_score: number|null;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  student_note: string | null;
  teacher_feedback: string | null;
}

interface SavedAnswerState {
  answerData: StudentAnswerPayload;
  isFlagged: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudentDocumentAssignmentClient({
  backHref,
  assignment,
  documentFiles,
  activeAttempt,
  initialSubmissionFiles,
  pastAttempts,
  questions,
  initialAnswers,
  serverNowIso,
  showScoreOnHistory,
}: {
  backHref: string;
  assignment: {
    id: string;
    title: string;
    description: string | null;
    instructions: string | null;
    assignment_mode: AssignmentMode;
    is_timed: boolean;
    duration_minutes: number;
    starts_at: string | null;
    due_at: string | null;
    max_attempts: number;
    allow_early_submit: boolean;
    auto_submit_on_expire: boolean;
    allow_late_submission: boolean;
    allow_resubmission: boolean;
    max_files: number;
    max_file_size_mb: number;
    allowed_file_types: string[];
    show_feedback: boolean;
    status: string;
  };
  documentFiles: StudentAssignmentDocumentFile[];
  activeAttempt: StudentAttemptSummary | null;
  initialSubmissionFiles: StudentUploadedSubmissionFile[];
  pastAttempts: StudentAttemptSummary[];
  questions: SanitizedStudentQuestion[];
  initialAnswers: Record<string, SavedAnswerState>;
  serverNowIso: string;
  showScoreOnHistory: boolean;
}) {
  const router = useRouter();
  const [selectedDocIndex, setSelectedDocIndex] = useState(0);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [submissionFiles, setSubmissionFiles] =
    useState<StudentUploadedSubmissionFile[]>(initialSubmissionFiles);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [studentNote, setStudentNote] = useState(activeAttempt?.student_note ?? "");

  const [answers, setAnswers] = useState<Record<string, SavedAnswerState>>(initialAnswers);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittedRef = useRef(false);

  const activeDoc = documentFiles[selectedDocIndex] ?? documentFiles[0] ?? null;

  const handleStart = async () => {
    setStarting(true);
    try {
      const res = await fetch(`/api/student/assignments/${assignment.id}/start`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể bắt đầu làm bài");
        return;
      }
      toast.success("Đã bắt đầu làm bài!");
      router.refresh();
    } finally {
      setStarting(false);
    }
  };

  const uploadSingleFile = async (file: File) => {
    if (!activeAttempt) {
      toast.error("Hãy nhấn \"Bắt đầu làm bài\" trước khi tải tệp lên.");
      return;
    }
    if (submissionFiles.length >= assignment.max_files) {
      toast.error(`Chỉ được phép nộp tối đa ${assignment.max_files} tệp.`);
      return;
    }
    setUploadingFile(true);
    setUploadProgressPct(25);
    try {
      const fd = new FormData();
      fd.append("file", file);
      setUploadProgressPct(55);
      const res = await fetch(`/api/student/attempts/${activeAttempt.id}/files`, {
        method: "POST",
        body: fd,
      });
      setUploadProgressPct(90);
      const json = await res.json();
      if (res.status === 409 && json.expired) {
        toast.info("Đã hết thời gian làm bài.");
        router.refresh();
        return;
      }
      if (!res.ok) {
        toast.error(json.error ?? "Tải tệp lên thất bại");
        return;
      }
      setSubmissionFiles((prev) => [
        ...prev,
        {
          id: json.file.id,
          fileName: json.file.file_name,
          mimeType: json.file.mime_type,
          fileSize: json.file.file_size,
          signedUrl: json.file.signedUrl,
          createdAt: json.file.created_at,
        },
      ]);
      setUploadProgressPct(100);
      toast.success(`Đã tải lên ${file.name}`);
    } finally {
      setUploadingFile(false);
      setTimeout(() => setUploadProgressPct(0), 500);
    }
  };

  const handleFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    for (const file of Array.from(list)) {
      await uploadSingleFile(file);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!activeAttempt) return;
    setDeletingFileId(fileId);
    try {
      const res = await fetch(
        `/api/student/attempts/${activeAttempt.id}/files?fileId=${encodeURIComponent(fileId)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể xóa tệp");
        return;
      }
      setSubmissionFiles((prev) => prev.filter((f) => f.id !== fileId));
      toast.success("Đã xóa tệp đính kèm.");
    } finally {
      setDeletingFileId(null);
    }
  };

  const handleSaveNote = async () => {
    if (!activeAttempt) return;
    await fetch(`/api/student/attempts/${activeAttempt.id}/files`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentNote }),
    });
  };

  const syncQuestionAnswer = async (questionId: string, state: SavedAnswerState) => {
    if (!activeAttempt) return;
    const res = await fetch(`/api/student/attempts/${activeAttempt.id}/answer`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId,
        answerData: state.answerData,
        isFlagged: state.isFlagged,
      }),
    });
    if (res.status === 409) {
      const json = await res.json();
      if (json.expired) {
        toast.info("Đã hết thời gian làm bài.");
        router.refresh();
      }
    }
  };

  const scheduleAnswerSave = (questionId: string, nextState: SavedAnswerState) => {
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void syncQuestionAnswer(questionId, nextState);
    }, 500);
  };

  const handleSubmit = useCallback(
    async (autoSubmit = false) => {
      if (!activeAttempt || submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      try {
        const res = await fetch(`/api/student/attempts/${activeAttempt.id}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ autoSubmit, studentNote }),
        });
        const json = await res.json();
        if (!res.ok) {
          submittedRef.current = false;
          setSubmitting(false);
          toast.error(json.error ?? "Nộp bài thất bại");
          return;
        }
        toast.success(
          autoSubmit
            ? "Đã hết giờ — hệ thống đã tự động nộp bài của bạn."
            : "Đã nộp bài thành công!"
        );
        setConfirmOpen(false);
        router.refresh();
      } catch {
        submittedRef.current = false;
        setSubmitting(false);
        toast.error("Lỗi mạng khi nộp bài.");
      }
    },
    [activeAttempt, router, studentNote]
  );

  const canStartNewAttempt =
    assignment.status === "published" &&
    !activeAttempt &&
    (pastAttempts.length === 0 ||
      (assignment.allow_resubmission && pastAttempts.length < assignment.max_attempts));

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách bài tập của lớp
        </Link>

        {/* Mobile sticky quick status bar */}
        {activeAttempt && assignment.is_timed ? (
          <div className="lg:hidden">
            <CountdownTimer
              expiresAt={activeAttempt.expires_at}
              serverNowIso={serverNowIso}
              onExpire={() => {
                if (assignment.auto_submit_on_expire) {
                  void handleSubmit(true);
                } else {
                  router.refresh();
                }
              }}
            />
          </div>
        ) : null}
      </div>

      {/* Main Split Workspace: Left Document Viewer (65-70%), Right Submission Panel (30-35%) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT AREA */}
        <div className="lg:col-span-8 space-y-5">
          {documentFiles.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {documentFiles.map((df, idx) => (
                <button
                  key={df.id}
                  type="button"
                  onClick={() => setSelectedDocIndex(idx)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    idx === selectedDocIndex
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  {df.fileName}
                </button>
              ))}
            </div>
          ) : null}

          {activeDoc ? (
            <DocumentViewer
              url={activeDoc.signedUrl}
              fileName={activeDoc.fileName}
              mimeType={activeDoc.mimeType}
            />
          ) : (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                Chưa có tệp đề gốc nào được đính kèm.
              </CardContent>
            </Card>
          )}

          {/* MIXED MODE: Interactive questions rendered cleanly below the original document */}
          {assignment.assignment_mode === "mixed" && questions.length > 0 ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">
                  Phần câu hỏi tương tác ({questions.length} câu)
                </h2>
                {!activeAttempt ? (
                  <Badge variant="secondary">Nhấn &quot;Bắt đầu làm bài&quot; để trả lời</Badge>
                ) : null}
              </div>

              {questions.map((q, idx) => {
                const state = answers[q.id] ?? { answerData: {}, isFlagged: false };
                return (
                  <ExamQuestion
                    key={q.id}
                    attemptId={activeAttempt?.id ?? ""}
                    question={q}
                    questionNumber={idx + 1}
                    answer={state.answerData}
                    isFlagged={state.isFlagged}
                    disabled={!activeAttempt || submitting}
                    onAnswerChange={(nextAnswer) =>
                      scheduleAnswerSave(q.id, { ...state, answerData: nextAnswer })
                    }
                    onToggleFlag={() => {
                      const nextState = { ...state, isFlagged: !state.isFlagged };
                      setAnswers((prev) => ({ ...prev, [q.id]: nextState }));
                      void syncQuestionAnswer(q.id, nextState);
                    }}
                  />
                );
              })}
            </div>
          ) : null}
        </div>

        {/* RIGHT AREA: Sticky Submission & Timer Panel */}
        <div className="lg:col-span-4 space-y-4">
          <div className="lg:sticky lg:top-20 space-y-4">
            <Card>
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-lg">{assignment.title}</CardTitle>
                  <Badge
                    variant={
                      activeAttempt
                        ? "warning"
                        : pastAttempts.length > 0
                          ? "success"
                          : "secondary"
                    }
                  >
                    {activeAttempt
                      ? "Đang làm bài"
                      : pastAttempts.length > 0
                        ? "Đã nộp bài"
                        : "Chưa làm"}
                  </Badge>
                </div>
                {assignment.description ? (
                  <CardDescription>{assignment.description}</CardDescription>
                ) : null}
                {assignment.instructions ? (
                  <p className="rounded-xl bg-muted/40 p-2.5 text-xs text-muted-foreground whitespace-pre-wrap">
                    {assignment.instructions}
                  </p>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Thời gian còn lại</span>
                    {activeAttempt ? (
                      assignment.is_timed ? (
                        <CountdownTimer
                          expiresAt={activeAttempt.expires_at}
                          serverNowIso={serverNowIso}
                          onExpire={() => {
                            if (assignment.auto_submit_on_expire) {
                              void handleSubmit(true);
                            } else {
                              router.refresh();
                            }
                          }}
                        />
                      ) : (
                        <span className="font-semibold text-foreground">Không giới hạn</span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Clock className="h-3.5 w-3.5" />
                        {assignment.is_timed ? `${assignment.duration_minutes} phút` : "Không giới hạn"}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Deadline</span>
                    <span className="font-medium">
                      {assignment.due_at ? formatDateTime(assignment.due_at) : "Không giới hạn"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Số lượt đã dùng</span>
                    <span className="font-medium">
                      {pastAttempts.length + (activeAttempt ? 1 : 0)} / {assignment.max_attempts}
                    </span>
                  </div>
                </div>

                {activeAttempt ? (
                  <div className="space-y-4">
                    {/* Drag & Drop Multi-file Upload */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        void handleFilesSelected(e.dataTransfer.files);
                      }}
                      className={`rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
                        dragActive
                          ? "border-primary bg-primary/10"
                          : "border-border bg-muted/20 hover:border-primary/50"
                      }`}
                    >
                      <label className="flex cursor-pointer flex-col items-center gap-1.5">
                        {uploadingFile ? (
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        ) : (
                          <FileUp className="h-6 w-6 text-primary" />
                        )}
                        <p className="text-xs font-semibold">
                          {uploadingFile
                            ? "Đang tải tệp bài làm lên..."
                            : "Kéo thả hoặc nhấn để chọn file bài làm"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Tối đa {assignment.max_files} tệp • {assignment.max_file_size_mb}MB/tệp •{" "}
                          {assignment.allowed_file_types.map((t) => `.${t}`).join(", ")}
                        </p>
                        <input
                          type="file"
                          multiple={assignment.max_files > 1}
                          accept={assignment.allowed_file_types.map((t) => `.${t}`).join(",")}
                          className="hidden"
                          disabled={uploadingFile || submissionFiles.length >= assignment.max_files}
                          onChange={(e) => {
                            void handleFilesSelected(e.target.files);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {uploadProgressPct > 0 ? (
                        <Progress value={uploadProgressPct} className="mt-3 h-1.5" />
                      ) : null}
                    </div>

                    {/* Uploaded Files List */}
                    {submissionFiles.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold">
                          File đã tải lên ({submissionFiles.length}/{assignment.max_files}):
                        </p>
                        {submissionFiles.map((f) => (
                          <div
                            key={f.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">{f.fileName}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {formatBytes(f.fileSize)}
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive shrink-0"
                              disabled={deletingFileId === f.id || submitting}
                              onClick={() => void handleDeleteFile(f.id)}
                              title="Xóa file trước khi nộp"
                            >
                              {deletingFileId === f.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Optional Submission Note */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        Ghi chú gửi giáo viên (tùy chọn)
                      </label>
                      <Textarea
                        rows={2}
                        value={studentNote}
                        onChange={(e) => setStudentNote(e.target.value)}
                        onBlur={() => void handleSaveNote()}
                        placeholder="Nhắn tin hoặc chú thích bài làm..."
                        className="text-xs"
                      />
                    </div>

                    <Button
                      type="button"
                      className="w-full"
                      size="lg"
                      disabled={submitting}
                      onClick={() => setConfirmOpen(true)}
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Nộp bài tập
                    </Button>
                  </div>
                ) : canStartNewAttempt ? (
                  <Button
                    type="button"
                    size="lg"
                    className="w-full"
                    disabled={starting}
                    onClick={() => void handleStart()}
                  >
                    {starting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PlayCircle className="h-4 w-4" />
                    )}
                    {pastAttempts.length > 0 ? "Nộp lại bài tập" : "Bắt đầu làm bài"}
                  </Button>
                ) : (
                  <div className="rounded-xl border border-border bg-muted/30 p-3 text-center text-xs text-muted-foreground">
                    {pastAttempts.length > 0
                      ? "Bạn đã hoàn thành số lượt nộp bài cho phép."
                      : "Bài tập hiện chưa mở hoặc đã quá hạn nộp."}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Submission History & Feedback */}
            {pastAttempts.length > 0 ? (
              <Card>
                <CardHeader className="py-3.5">
                  <CardTitle className="text-sm flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    Lịch sử bài đã nộp ({pastAttempts.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {pastAttempts.map((att) => (
                    <div
                      key={att.id}
                      className="rounded-xl border border-border p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">Lượt #{att.attempt_number}</span>
                        <Badge variant={att.status === "graded" ? "success" : "secondary"}>
                          {att.status === "graded" ? "Đã chấm điểm" : "Chờ giáo viên chấm"}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Nộp lúc: {formatDateTime(att.submitted_at)}
                      </p>
                      {showScoreOnHistory && att.status === "graded" ? (
                        <p className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                          <Award className="h-3.5 w-3.5" />
                          Điểm: {formatScore(Number(att.total_score), Number(att.max_score))}
                        </p>
                      ) : null}
                      {assignment.show_feedback && att.teacher_feedback ? (
                        <p className="rounded-lg bg-muted/50 p-2 text-foreground">
                          Nhận xét của GV: {att.teacher_feedback}
                        </p>
                      ) : null}
                      <Button variant="outline" size="sm" className="w-full" asChild>
                        <Link href={`/student/results/${att.id}`}>Xem chi tiết bài nộp</Link>
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      </div>

      {/* Fixed Mobile Quick-Submit Bar */}
      {activeAttempt ? (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
          <div className="text-xs">
            <p className="font-semibold">{submissionFiles.length} file đính kèm</p>
            <p className="text-[11px] text-muted-foreground truncate">
              {assignment.is_timed ? "Đồng hồ ở đầu trang" : "Không giới hạn thời gian"}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={submitting}
            onClick={() => setConfirmOpen(true)}
          >
            <Send className="h-3.5 w-3.5" />
            Nộp bài
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Xác nhận nộp bài chính thức?"
        description={`Bạn đang có ${submissionFiles.length} tệp bài làm đính kèm.${
          submissionFiles.length === 0 && assignment.assignment_mode === "original_document"
            ? " Lưu ý: bạn chưa tải lên file bài làm nào."
            : ""
        } Sau khi nộp, bạn sẽ không thể chỉnh sửa hoặc xóa file của lượt này.`}
        confirmLabel="Xác nhận nộp bài"
        cancelLabel="Quay lại"
        loading={submitting}
        onConfirm={() => void handleSubmit(false)}
      />
    </div>
  );
}
