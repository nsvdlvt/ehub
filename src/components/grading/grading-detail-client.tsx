"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Download, ExternalLink, FileText, History, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { QUESTION_TYPE_LABELS } from "@/constants/app";
import { formatDateTime } from "@/lib/utils/cn";
import type { AssignmentMode, QuestionType, RichTextDoc, StudentAnswerPayload } from "@/types/database";
import { toast } from "sonner";

export interface TeacherGradingSubmissionFile {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  signedUrl: string | null;
  createdAt: string;
}

export interface GradableQuestionItem {
  questionId: string;
  questionType: QuestionType;
  promptJson: RichTextDoc;
  promptText: string;
  maxPoints: number;
  pointsAwarded: number;
  isCorrect: boolean | null;
  answerData: StudentAnswerPayload;
  graderFeedback: string;
  options: Array<{ id: string; label: string; content_text: string; is_correct: boolean }>;
  sampleAnswer?: string;
  uploadedFileUrl?: string | null;
}

export function GradingDetailClient({
  attemptId,
  assignmentId,
  assignmentTitle,
  assignmentMode = "interactive",
  backHref = "/teacher/grading",
  studentName,
  studentEmail,
  startedAt,
  submittedAt,
  studentNote,
  initialOverallFeedback,
  initialDirectScore = 0,
  directMaxScore = 10,
  submissionFiles = [],
  items,
  history,
}: {
  attemptId: string;
  assignmentId: string;
  assignmentTitle: string;
  assignmentMode?: AssignmentMode;
  backHref?: string;
  studentName: string;
  studentEmail: string;
  startedAt?: string | null;
  submittedAt: string | null;
  studentNote?: string | null;
  initialOverallFeedback: string;
  initialDirectScore?: number;
  directMaxScore?: number;
  submissionFiles?: TeacherGradingSubmissionFile[];
  items: GradableQuestionItem[];
  history: Array<{
    id: string;
    question_id: string | null;
    previous_score: number | null;
    new_score: number;
    feedback: string | null;
    grading_type: string;
    created_at: string;
  }>;
}) {
  const router = useRouter();
  const [scores, setScores] = useState<Record<string, number>>(
    Object.fromEntries(items.map((i) => [i.questionId, i.pointsAwarded]))
  );
  const [feedbacks, setFeedbacks] = useState<Record<string, string>>(
    Object.fromEntries(items.map((i) => [i.questionId, i.graderFeedback]))
  );
  const [directScore, setDirectScore] = useState<number>(initialDirectScore);
  const [directMax, setDirectMax] = useState<number>(directMaxScore);
  const [previewFileIndex, setPreviewFileIndex] = useState(0);
  const [overallFeedback, setOverallFeedback] = useState(initialOverallFeedback);
  const [saving, setSaving] = useState(false);

  const isDocumentOnly = items.length === 0;
  const totalScore = isDocumentOnly
    ? Number(directScore || 0)
    : Object.values(scores).reduce((sum, n) => sum + Number(n || 0), 0);
  const maxScore = isDocumentOnly
    ? Number(directMax || 10)
    : items.reduce((sum, i) => sum + i.maxPoints, 0);

  const handleSaveGrades = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/teacher/grading/${attemptId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          overallFeedback,
          directScore: isDocumentOnly ? directScore : undefined,
          directMaxScore: isDocumentOnly ? directMax : undefined,
          items: items.map((i) => ({
            questionId: i.questionId,
            pointsAwarded: scores[i.questionId] ?? 0,
            feedback: feedbacks[i.questionId] ?? "",
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu điểm");
        return;
      }
      toast.success("Đã lưu điểm, nhận xét và trả bài cho học sinh!");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const gradingTypeLabels: Record<string, string> = {
    auto: "Chấm tự động",
    manual: "Chấm thủ công",
    override: "Điều chỉnh điểm",
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-16">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={backHref}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại bài tập
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">
            {studentName} — {assignmentTitle}
          </h1>
          <p className="text-xs text-muted-foreground">
            {studentEmail}
            {startedAt ? ` • Bắt đầu: ${formatDateTime(startedAt)}` : ""}
            {submittedAt ? ` • Nộp lúc ${formatDateTime(submittedAt)}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-border bg-card px-4 py-2 text-right">
            <p className="text-[11px] text-muted-foreground">Tổng điểm</p>
            <p className="text-lg font-bold text-primary">
              {totalScore.toFixed(2)} / {maxScore.toFixed(2)}
            </p>
          </div>
          <Button type="button" onClick={handleSaveGrades} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu điểm &amp; Trả bài
          </Button>
        </div>
      </div>

      {/* Uploaded Submission Files + Inline Preview */}
      {submissionFiles.length > 0 || studentNote || assignmentMode !== "interactive" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              File bài làm &amp; Ghi chú của học sinh ({submissionFiles.length} file)
            </CardTitle>
            <CardDescription>
              Xem trực tiếp PDF, tài liệu Office hoặc ảnh và tải xuống từng file bài làm.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {studentNote ? (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <p className="font-semibold text-muted-foreground mb-1">Ghi chú của học sinh:</p>
                <p className="whitespace-pre-wrap text-foreground">{studentNote}</p>
              </div>
            ) : null}

            {submissionFiles.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Học sinh chưa tải lên file bài làm nào trong lượt này.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {submissionFiles.map((sf, idx) => (
                    <div
                      key={sf.id}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                        idx === previewFileIndex
                          ? "border-primary bg-primary/10 font-medium"
                          : "border-border bg-card"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewFileIndex(idx)}
                        className="inline-flex items-center gap-1.5 hover:text-primary"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>{sf.fileName}</span>
                      </button>
                      {sf.signedUrl ? (
                        <a
                          href={sf.signedUrl}
                          download={sf.fileName}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-primary"
                          title="Tải xuống file"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>

                {submissionFiles[previewFileIndex]?.signedUrl ? (
                  <DocumentViewer
                    url={submissionFiles[previewFileIndex].signedUrl!}
                    fileName={submissionFiles[previewFileIndex].fileName}
                    mimeType={submissionFiles[previewFileIndex].mimeType}
                  />
                ) : null}
              </>
            )}

            {isDocumentOnly ? (
              <div className="grid gap-4 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="direct-score">Điểm bài làm</Label>
                  <Input
                    id="direct-score"
                    type="number"
                    min={0}
                    max={directMax}
                    step={0.25}
                    value={directScore}
                    onChange={(e) => setDirectScore(Number(e.target.value) || 0)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="direct-max">Thang điểm tối đa</Label>
                  <Input
                    id="direct-max"
                    type="number"
                    min={0.5}
                    max={1000}
                    step={0.5}
                    value={directMax}
                    onChange={(e) => setDirectMax(Number(e.target.value) || 10)}
                  />
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Per-Question Review & Scoring */}
      <div className="space-y-4">
        {items.map((item, idx) => (
          <Card key={item.questionId}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/20 py-3.5">
              <div className="flex items-center gap-2">
                <Badge>Câu {idx + 1}</Badge>
                <Badge variant="secondary">
                  {QUESTION_TYPE_LABELS[item.questionType]}
                </Badge>
                {item.isCorrect === true ? (
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Tự động: Đúng
                  </Badge>
                ) : item.isCorrect === false ? (
                  <Badge variant="destructive">Tự động: Sai</Badge>
                ) : (
                  <Badge variant="warning">Chấm thủ công</Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Label htmlFor={`pts-${item.questionId}`} className="text-xs">
                  Điểm:
                </Label>
                <Input
                  id={`pts-${item.questionId}`}
                  type="number"
                  min={0}
                  max={item.maxPoints}
                  step={0.5}
                  value={scores[item.questionId] ?? 0}
                  onChange={(e) =>
                    setScores((prev) => ({
                      ...prev,
                      [item.questionId]: Number(e.target.value) || 0,
                    }))
                  }
                  className="h-8 w-20 text-xs"
                />
                <span className="text-xs text-muted-foreground">/ {item.maxPoints}</span>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              <RichTextRenderer
                doc={item.promptJson}
                fallbackText={item.promptText}
                className="text-sm"
              />

              {/* Student Answer Display */}
              <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Câu trả lời của học sinh
                </p>
                {item.options.length > 0 &&
                (item.questionType === "single_choice" ||
                  item.questionType === "true_false" ||
                  item.questionType === "multiple_choice") ? (
                  <div className="space-y-1.5 text-sm">
                    {item.options.map((opt) => {
                      const chosen =
                        item.answerData.selected_option_id === opt.id ||
                        item.answerData.selected_option_ids?.includes(opt.id);
                      return (
                        <div
                          key={opt.id}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                            chosen
                              ? opt.is_correct
                                ? "bg-emerald-500/15 font-medium"
                                : "bg-destructive/15 font-medium"
                              : opt.is_correct
                                ? "border border-emerald-500/30"
                                : ""
                          }`}
                        >
                          <span>
                            <strong className="mr-2 font-mono text-xs">{opt.label}.</strong>
                            {opt.content_text}
                          </span>
                          <span className="text-xs">
                            {chosen ? "Đã chọn" : ""} {opt.is_correct ? "(Đáp án đúng)" : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : item.questionType === "file_upload" ? (
                  item.uploadedFileUrl ? (
                    <Button variant="outline" size="sm" asChild>
                      <a href={item.uploadedFileUrl} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Tải xuống {item.answerData.file_name || "Tệp bài nộp"}
                      </a>
                    </Button>
                  ) : (
                    <p className="text-sm text-muted-foreground">Chưa tải lên tệp nào.</p>
                  )
                ) : (
                  <p className="text-sm whitespace-pre-wrap">
                    {item.answerData.text_value ||
                      (item.answerData.matching_pairs
                        ? JSON.stringify(item.answerData.matching_pairs)
                        : item.answerData.ordered_option_ids
                          ? `${item.answerData.ordered_option_ids.length} mục đã sắp xếp`
                          : "Chưa có câu trả lời.")}
                  </p>
                )}

                {item.sampleAnswer ? (
                  <p className="border-t border-border pt-2 text-xs text-muted-foreground">
                    <strong>Đáp án mẫu / Thang chấm:</strong> {item.sampleAnswer}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Nhận xét cho câu hỏi (tùy chọn)
                </Label>
                <Input
                  value={feedbacks[item.questionId] ?? ""}
                  onChange={(e) =>
                    setFeedbacks((prev) => ({
                      ...prev,
                      [item.questionId]: e.target.value,
                    }))
                  }
                  placeholder="Thêm nhận xét cho câu trả lời này..."
                />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Overall Feedback */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nhận xét chung của giáo viên</CardTitle>
          <CardDescription>
            Hiển thị cho học sinh khi kết quả được công bố.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={overallFeedback}
            onChange={(e) => setOverallFeedback(e.target.value)}
            placeholder="Tổng kết nhận xét, điểm mạnh và gợi ý ôn tập tiếp theo..."
          />
          <div className="flex justify-between">
            <Button variant="outline" asChild>
              <Link href={`/teacher/results/${assignmentId}`}>Xem thống kê lớp</Link>
            </Button>
            <Button type="button" onClick={handleSaveGrades} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Lưu tất cả điểm
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Grading History */}
      {history.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4" />
              Lịch sử chấm & điều chỉnh điểm
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border text-xs">
            {history.map((rec) => (
              <div key={rec.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <div>
                  <span className="font-semibold">
                    {gradingTypeLabels[rec.grading_type] ?? rec.grading_type}
                  </span>
                  {" • "}
                  Điểm: {rec.previous_score ?? "—"} → <strong>{rec.new_score}</strong>
                  {rec.feedback ? ` — "${rec.feedback}"` : ""}
                </div>
                <span className="text-muted-foreground">
                  {formatDateTime(rec.created_at)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
