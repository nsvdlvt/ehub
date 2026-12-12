"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileUploader } from "@/components/shared/file-uploader";
import { QUESTION_TYPE_LABELS } from "@/constants/app";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import type { ParsedImportedQuestion } from "@/features/imports/ocr-provider";
import type { QuestionType } from "@/types/database";
import { toast } from "sonner";

export function ExamImportClient({
  subjects,
  recentImports,
}: {
  subjects: Array<{ id: string; name: string }>;
  recentImports: Array<{
    id: string;
    file_name: string;
    file_type: string;
    status: string;
    provider_name: string;
    target_exam_id: string | null;
    created_at: string;
  }>;
}) {
  const router = useRouter();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [importId, setImportId] = useState<string | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [ocrSucceeded, setOcrSucceeded] = useState<boolean>(false);
  const [rawText, setRawText] = useState<string>("");

  const [examTitle, setExamTitle] = useState("");
  const [subjectId, setSubjectId] = useState("none");
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [questions, setQuestions] = useState<ParsedImportedQuestion[]>([]);
  const [committing, setCommitting] = useState(false);

  const handleUploadAndProcess = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/teacher/imports", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Tải lên thất bại");
        return;
      }

      setImportId(json.importRecord.id);
      setSignedUrl(json.signedUrl);
      setOcrNotice(json.notice);
      setOcrSucceeded(Boolean(json.ocrSucceeded));
      setRawText(json.importRecord.raw_extracted_text ?? "");
      setExamTitle(selectedFile.name.replace(/\.[^.]+$/, ""));
      setQuestions(
        Array.isArray(json.questions) && json.questions.length > 0
          ? json.questions
          : [
              {
                question_type: "single_choice",
                prompt_text: "",
                points: 1,
                options: [
                  { label: "A", content_text: "", is_correct: false },
                  { label: "B", content_text: "", is_correct: false },
                  { label: "C", content_text: "", is_correct: false },
                  { label: "D", content_text: "", is_correct: false },
                ],
              },
            ]
      );

      toast.success("Đã tải tài liệu lên hệ thống lưu trữ");
    } finally {
      setUploading(false);
    }
  };

  const handleCommit = async () => {
    if (!importId) return;
    if (!examTitle.trim()) {
      toast.error("Vui lòng nhập tên đề thi.");
      return;
    }
    const validQuestions = questions.filter((q) => q.prompt_text.trim().length > 0);
    if (validQuestions.length === 0) {
      toast.error("Vui lòng đảm bảo có ít nhất một câu hỏi có nội dung đề bài.");
      return;
    }

    setCommitting(true);
    try {
      const res = await fetch(`/api/teacher/imports/${importId}/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examTitle,
          subjectId: subjectId === "none" ? null : subjectId,
          durationMinutes,
          questions: validQuestions,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu các câu hỏi đã nhập");
        return;
      }
      toast.success("Đã lưu các câu hỏi đã nhập vào đề thi nháp mới!");
      router.push(`/teacher/exams/${json.examId}/edit`);
    } finally {
      setCommitting(false);
    }
  };

  const importStatusLabels: Record<string, string> = {
    pending: "Đang chờ",
    processing: "Đang xử lý",
    parsed: "Đã trích xuất",
    committed: "Đã lưu vào đề",
    failed: "Thất bại",
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/teacher/exams"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách đề thi
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Nhập đề thi từ tài liệu</h1>
        <p className="text-sm text-muted-foreground">
          Tải tệp PDF, Word (.docx), PNG hoặc JPG lên Supabase Storage, kiểm tra các câu hỏi được trích xuất và lưu vào ngân hàng đề thi.
        </p>
      </div>

      {/* Step 1: Upload */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Tải lên tài liệu</CardTitle>
          <CardDescription>
            Tệp DOCX được phân tích tự động trên máy chủ. Tệp PDF và hình ảnh được lưu trữ an toàn và sử dụng OCR nếu đã cấu hình, hoặc chuyển sang kiểm tra thủ công.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FileUploader
            selectedFile={selectedFile}
            onFileSelect={setSelectedFile}
            disabled={uploading}
          />
          <Button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={handleUploadAndProcess}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {uploading ? "Đang tải lên & xử lý..." : "Tải lên & Trích xuất tài liệu"}
          </Button>
        </CardContent>
      </Card>

      {/* Step 2: Review & Edit */}
      {importId ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">2. Kiểm tra & Duyệt câu hỏi</CardTitle>
                <CardDescription>
                  Chỉnh sửa nội dung đã nhận diện trước khi lưu thành đề thi nháp.
                </CardDescription>
              </div>
              {signedUrl ? (
                <Button variant="outline" size="sm" asChild>
                  <a href={signedUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Xem tệp đã tải lên
                  </a>
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {ocrNotice ? (
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-sm ${
                  ocrSucceeded
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                }`}
              >
                {ocrSucceeded ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{ocrNotice}</span>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="imp-title">Tên đề thi mới</Label>
                <Input
                  id="imp-title"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Môn học</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Môn học" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Chưa chọn</SelectItem>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imp-dur">Thời lượng (phút)</Label>
                <Input
                  id="imp-dur"
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 45)}
                />
              </div>
            </div>

            {rawText ? (
              <details className="rounded-xl border border-border p-3 text-xs">
                <summary className="cursor-pointer font-medium">
                  Xem văn bản thô đã trích xuất ({rawText.length} ký tự)
                </summary>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-muted-foreground">
                  {rawText}
                </pre>
              </details>
            ) : null}

            <div className="space-y-4">
              {questions.map((q, qIdx) => (
                <div
                  key={qIdx}
                  className="space-y-3 rounded-xl border border-border p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge>Câu {qIdx + 1}</Badge>
                      <Badge variant="outline">
                        {QUESTION_TYPE_LABELS[q.question_type as QuestionType] ??
                          q.question_type.replace("_", " ")}
                      </Badge>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setQuestions((prev) => prev.filter((_, i) => i !== qIdx))
                      }
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                  <Textarea
                    value={q.prompt_text}
                    placeholder="Nhập nội dung câu hỏi..."
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((item, i) =>
                          i === qIdx ? { ...item, prompt_text: e.target.value } : item
                        )
                      )
                    }
                  />
                  {q.options.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === qIdx
                                    ? {
                                        ...item,
                                        options: item.options.map((o, oi) => ({
                                          ...o,
                                          is_correct: item.question_type === "multiple_choice"
                                            ? oi === optIdx ? !o.is_correct : o.is_correct
                                            : oi === optIdx,
                                        })),
                                      }
                                    : item
                                )
                              )
                            }
                            className={`h-8 w-8 shrink-0 rounded-lg border text-xs font-bold cursor-pointer ${
                              opt.is_correct
                                ? "border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100"
                                : "border-border bg-muted"
                            }`}
                          >
                            {opt.is_correct ? "✓ " : ""}{opt.label}
                          </button>
                          <Input
                            value={opt.content_text}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === qIdx
                                    ? {
                                        ...item,
                                        options: item.options.map((o, oi) =>
                                          oi === optIdx
                                            ? { ...o, content_text: e.target.value }
                                            : o
                                        ),
                                      }
                                    : item
                                )
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {q.warnings?.map((warning) => (
                    <p key={warning} className="text-xs text-amber-700 dark:text-amber-300">{warning}</p>
                  ))}
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                    <p className="text-xs font-semibold">Giải thích</p>
                    <RichTextEditor
                      compact
                      value={q.explanation_json ?? { type: "doc", content: [{ type: "paragraph" }] }}
                      onChange={(doc) => setQuestions((previous) => previous.map((item, index) =>
                        index === qIdx ? { ...item, explanation_json: doc } : item))}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setQuestions((prev) => [
                    ...prev,
                    {
                      question_type: "single_choice",
                      prompt_text: "",
                      points: 1,
                      options: [
                        { label: "A", content_text: "", is_correct: false },
                        { label: "B", content_text: "", is_correct: false },
                        { label: "C", content_text: "", is_correct: false },
                        { label: "D", content_text: "", is_correct: false },
                      ],
                    },
                  ])
                }
              >
                <Plus className="h-4 w-4" />
                Thêm câu hỏi
              </Button>

              <Button type="button" disabled={committing} onClick={handleCommit}>
                {committing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Lưu các câu hỏi đã duyệt vào đề thi
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Recent Imports */}
      {recentImports.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lịch sử nhập tài liệu gần đây</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {recentImports.map((imp) => (
              <div
                key={imp.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium">{imp.file_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {imp.file_type.toUpperCase()} • Công cụ: {imp.provider_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">
                    {importStatusLabels[imp.status] ?? imp.status.replace("_", " ")}
                  </Badge>
                  {imp.target_exam_id ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teacher/exams/${imp.target_exam_id}/edit`}>
                        Mở đề thi
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
