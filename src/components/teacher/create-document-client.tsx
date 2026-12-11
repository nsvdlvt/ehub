"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  KeyRound,
  Loader2,
  Paperclip,
  Replace,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { DocumentViewer } from "@/components/documents/document-viewer";
import {
  DEFAULT_DRAFT_CONFIG,
  type DraftConfigJson,
  type HydratedAssignmentDraft,
} from "@/lib/classes/draft-types";
import type { AssignmentDraftFileItem } from "@/types/database";

const DOC_ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg";
const SOLUTION_ACCEPT = ".pdf,.doc,.docx,.png,.jpg,.jpeg";
const SUBMISSION_FORMAT_OPTIONS = ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "jpg", "png"];

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocal(val: string): string | null {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CreateDocumentClient({
  classCode,
  className,
  initialDraft,
}: {
  classCode: string;
  className: string;
  initialDraft: HydratedAssignmentDraft | null;
}) {
  const router = useRouter();
  const mainFileInputRef = useRef<HTMLInputElement | null>(null);
  const solutionInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  const [draftId, setDraftId] = useState<string | null>(initialDraft?.id ?? null);
  const [title, setTitle] = useState(initialDraft?.title ?? "");
  const [description, setDescription] = useState(initialDraft?.description ?? "");
  const [files, setFiles] = useState<AssignmentDraftFileItem[]>(
    initialDraft?.filesJson ?? []
  );
  const [solutionFile, setSolutionFile] = useState<AssignmentDraftFileItem | null>(
    initialDraft?.solutionFile ?? null
  );
  const [config, setConfig] = useState<DraftConfigJson>(
    initialDraft?.configJson ?? DEFAULT_DRAFT_CONFIG
  );

  const [activePreviewId, setActivePreviewId] = useState<string | null>(
    initialDraft?.filesJson[0]?.id ?? null
  );
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  const [dragMain, setDragMain] = useState(false);
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showStudentPreview, setShowStudentPreview] = useState(false);

  const activePreviewFile =
    files.find((f) => f.id === activePreviewId) ?? files[0] ?? null;

  const uploadSingleFile = async (
    file: File,
    role: AssignmentDraftFileItem["fileRole"]
  ): Promise<AssignmentDraftFileItem | null> => {
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploadingLabel(file.name);
    setUploadProgress(25);
    setError(null);

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("parseQuestions", "false");

      const progressTimer = setInterval(() => {
        setUploadProgress((p) => (p < 85 ? p + 12 : p));
      }, 250);

      const res = await fetch(`/api/teacher/classes/${classCode}/assignments/upload`, {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });

      clearInterval(progressTimer);
      setUploadProgress(100);

      const data = await res.json();
      if (!res.ok || !data.file) {
        throw new Error(data.error || "Tải tệp lên thất bại.");
      }

      return {
        id: crypto.randomUUID(),
        storageBucket: data.file.storageBucket,
        storagePath: data.file.storagePath,
        fileName: data.file.fileName,
        mimeType: data.file.mimeType,
        fileSize: data.file.fileSize,
        signedUrl: data.file.signedUrl,
        fileRole: role,
      };
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        setNotice("Đã hủy tải tệp lên.");
        return null;
      }
      setError(err instanceof Error ? err.message : "Không thể tải tệp lên.");
      return null;
    } finally {
      uploadAbortRef.current = null;
      setUploadingLabel(null);
      setUploadProgress(0);
    }
  };

  const handleMainFilesSelected = async (selectedList: FileList | null) => {
    if (!selectedList || selectedList.length === 0) return;
    const incoming = Array.from(selectedList);

    for (let i = 0; i < incoming.length; i += 1) {
      const file = incoming[i];
      const hasMainAlready = files.some((f) => f.fileRole === "original_document");
      const role: AssignmentDraftFileItem["fileRole"] =
        !hasMainAlready && i === 0 ? "original_document" : "supporting_attachment";

      const uploaded = await uploadSingleFile(file, role);
      if (uploaded) {
        setFiles((prev) => [...prev, uploaded]);
        setActivePreviewId(uploaded.id);
        if (!title.trim() && role === "original_document") {
          setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
        }
      }
    }
  };

  const handleReplaceFile = async (file: File | null) => {
    if (!file || !replaceTargetId) return;
    const existing = files.find((f) => f.id === replaceTargetId);
    const uploaded = await uploadSingleFile(
      file,
      existing?.fileRole ?? "original_document"
    );
    if (uploaded) {
      setFiles((prev) =>
        prev.map((f) => (f.id === replaceTargetId ? uploaded : f))
      );
      setActivePreviewId(uploaded.id);
    }
    setReplaceTargetId(null);
  };

  const handleSolutionSelected = async (file: File | null) => {
    if (!file) return;
    const uploaded = await uploadSingleFile(file, "solution_file");
    if (uploaded) {
      setSolutionFile(uploaded);
    }
  };

  const handleSetMainDocument = (id: string) => {
    setFiles((prev) =>
      prev.map((f) => ({
        ...f,
        fileRole: f.id === id ? "original_document" : "supporting_attachment",
      }))
    );
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => {
      const next = prev.filter((f) => f.id !== id);
      if (next.length > 0 && !next.some((f) => f.fileRole === "original_document")) {
        next[0] = { ...next[0], fileRole: "original_document" };
      }
      if (activePreviewId === id) {
        setActivePreviewId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const toggleAllowedFormat = (fmt: string) => {
    setConfig((prev) => {
      const exists = prev.allowedFileTypes.includes(fmt);
      const next = exists
        ? prev.allowedFileTypes.filter((t) => t !== fmt)
        : [...prev.allowedFileTypes, fmt];
      return { ...prev, allowedFileTypes: next.length > 0 ? next : [fmt] };
    });
  };

  const saveDocumentDraft = async (goToReview = false) => {
    if (files.length === 0) {
      setError("Vui lòng tải lên ít nhất một file đề gốc trước khi tiếp tục.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const resolvedTitle =
        title.trim() ||
        files[0].fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");

      let currentId = draftId;
      if (!currentId) {
        const res = await fetch(`/api/teacher/classes/${classCode}/drafts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            creationMode: "original_document",
            title: resolvedTitle,
            description: description || null,
            filesJson: files,
            solutionFile,
            configJson: config,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể tạo bản nháp.");
        currentId = data.draftId;
        setDraftId(currentId);
      } else {
        const res = await fetch(
          `/api/teacher/classes/${classCode}/drafts/${currentId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: resolvedTitle,
              description: description || null,
              filesJson: files,
              solutionFile,
              configJson: config,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể cập nhật bản nháp.");
      }

      if (goToReview) {
        router.push(
          `/teacher/classes/${classCode}/assignments/create/${currentId}/document-review`
        );
      } else {
        router.replace(
          `/teacher/classes/${classCode}/assignments/create/document?draftId=${currentId}`,
          { scroll: false }
        );
        setNotice("Đã lưu bản nháp tài liệu gốc vào hệ thống.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu tài liệu.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <Link
            href={`/teacher/classes/${classCode}/assignments/create`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại chọn chế độ tạo bài
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Giao bài bằng file gốc — Lớp {className}
          </h1>
          <p className="text-sm text-muted-foreground">
            Giữ nguyên định dạng gốc của PDF, Word, PowerPoint, Excel hoặc ảnh. Học sinh
            xem đề nguyên bản và tải file bài làm lên.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-medium">
          <span className="rounded-md bg-violet-600 px-2 py-1 text-white">
            1. Tải tài liệu &amp; Cấu hình
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-1.5 py-1 text-muted-foreground">2. Rà soát tài liệu</span>
          <span className="text-muted-foreground">→</span>
          <span className="px-1.5 py-1 text-muted-foreground">3. Xuất bản</span>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Main Layout: Document Upload + Preview (7 cols) | Assignment Config (5 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT MAIN PANEL: Files, Preview & Dedicated Solution Upload */}
        <div className="space-y-6 lg:col-span-7">
          {/* Document Upload Card */}
          <section className="space-y-4 rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-violet-600" />
                <h2 className="text-base font-bold text-foreground">
                  Tài liệu đề bài gốc &amp; tệp đính kèm
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">
                Không tách thành HTML câu hỏi
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragMain(true);
              }}
              onDragLeave={() => setDragMain(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragMain(false);
                void handleMainFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => mainFileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
                dragMain
                  ? "border-violet-500 bg-violet-50/70 dark:bg-violet-950/30"
                  : "border-border bg-muted/20 hover:border-violet-400"
              }`}
            >
              <input
                ref={mainFileInputRef}
                type="file"
                multiple
                accept={DOC_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  void handleMainFilesSelected(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={replaceInputRef}
                type="file"
                accept={DOC_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  void handleReplaceFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <FileUp className="mb-2.5 h-8 w-8 text-violet-600" />
              <p className="text-sm font-semibold text-foreground">
                Kéo thả hoặc nhấn để chọn một hoặc nhiều file đề bài
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Hỗ trợ: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, PNG, JPG, JPEG
              </p>
            </div>

            {uploadingLabel && (
              <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3 dark:border-violet-800 dark:bg-violet-950/30">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-600" />
                    Đang tải lên: {uploadingLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => uploadAbortRef.current?.abort()}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-destructive hover:bg-destructive/10"
                  >
                    <X className="h-3 w-3" /> Hủy
                  </button>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-violet-200">
                  <div
                    className="h-full bg-violet-600 transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Uploaded Files List */}
            {files.length > 0 && (
              <div className="space-y-2">
                {files.map((f) => {
                  const isMain = f.fileRole === "original_document";
                  const isPreviewing = activePreviewFile?.id === f.id;
                  return (
                    <div
                      key={f.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm ${
                        isPreviewing
                          ? "border-violet-400 bg-violet-50/40 dark:bg-violet-950/20"
                          : "border-border bg-background"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActivePreviewId(f.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-violet-600" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {f.fileName}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatFileSize(f.fileSize)} · {f.mimeType}
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSetMainDocument(f.id)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                            isMain
                              ? "bg-violet-600 text-white"
                              : "border border-border text-muted-foreground hover:bg-muted"
                          }`}
                        >
                          {isMain ? "Đề bài chính" : "Đặt làm đề chính"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceTargetId(f.id);
                            replaceInputRef.current?.click();
                          }}
                          className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted"
                          title="Thay thế tệp"
                        >
                          <Replace className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(f.id)}
                          className="rounded-lg border border-border p-1.5 text-muted-foreground hover:border-destructive hover:text-destructive"
                          title="Xóa tệp"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Inline Document Preview */}
            {activePreviewFile?.signedUrl && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Xem trước: {activePreviewFile.fileName}</span>
                  <button
                    type="button"
                    onClick={() => setShowStudentPreview(true)}
                    className="inline-flex items-center gap-1 text-violet-600 hover:underline"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Xem trước giao diện học sinh
                  </button>
                </div>
                <DocumentViewer
                  url={activePreviewFile.signedUrl}
                  fileName={activePreviewFile.fileName}
                  mimeType={activePreviewFile.mimeType}
                />
              </div>
            )}
          </section>

          {/* Dedicated Detailed Solution Upload Section */}
          <section className="space-y-4 rounded-2xl border border-amber-300/70 bg-amber-50/30 p-6 dark:border-amber-800/70 dark:bg-amber-950/10">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                  <KeyRound className="h-5 w-5 text-amber-600" />
                  Upload lời giải chi tiết
                </h2>
                <p className="text-xs text-muted-foreground">
                  Lưu tách biệt hoàn toàn với file đề gốc. Hỗ trợ PDF, DOC, DOCX, PNG, JPG, JPEG.
                </p>
              </div>
            </div>

            <input
              ref={solutionInputRef}
              type="file"
              accept={SOLUTION_ACCEPT}
              className="hidden"
              onChange={(e) => {
                void handleSolutionSelected(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />

            {solutionFile ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-background p-3.5">
                <div className="flex items-center gap-2.5">
                  <Paperclip className="h-4 w-4 text-amber-600" />
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {solutionFile.fileName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(solutionFile.fileSize)} · Tách riêng làm tài liệu lời giải
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => solutionInputRef.current?.click()}
                    className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                  >
                    Thay tệp lời giải
                  </button>
                  <button
                    type="button"
                    onClick={() => setSolutionFile(null)}
                    className="rounded-lg border border-border p-1.5 text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => solutionInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-amber-400 bg-background/80 px-4 py-5 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-50 dark:text-amber-200"
              >
                <Upload className="h-4 w-4" />
                Chọn file lời giải chi tiết (PDF, Word hoặc ảnh)
              </button>
            )}
          </section>
        </div>

        {/* RIGHT PANEL: Assignment Configuration */}
        <aside className="space-y-5 rounded-2xl border border-border bg-card p-6 lg:col-span-5">
          <div className="border-b border-border pb-3">
            <h2 className="text-base font-bold text-foreground">
              Cấu hình bài tập &amp; Nộp bài
            </h2>
            <p className="text-xs text-muted-foreground">
              Lớp: <strong className="text-foreground">{className}</strong>
            </p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Tiêu đề bài tập *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Đề thi thử Toán - Chuyên đề Hình học"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-violet-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Mô tả / Hướng dẫn học sinh</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Hướng dẫn làm bài, quy định chụp ảnh hoặc đặt tên file nộp..."
                className="w-full rounded-xl border border-border bg-background p-2.5 text-sm outline-none focus:border-violet-500"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Thời gian mở</label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocal(config.startsAt)}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      startsAt: fromDatetimeLocal(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Deadline nộp bài</label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocal(config.dueAt)}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      dueAt: fromDatetimeLocal(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2.5">
              <div className="flex items-center gap-2 text-xs font-medium">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span>Giới hạn thời gian làm bài</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={config.isTimed}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, isTimed: e.target.checked }))
                  }
                  className="h-4 w-4 accent-violet-600"
                />
                {config.isTimed && (
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={config.durationMinutes}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        durationMinutes: Number(e.target.value) || 45,
                      }))
                    }
                    className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-xs"
                  />
                )}
                {config.isTimed && <span className="text-xs text-muted-foreground">phút</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Số file tối đa học sinh nộp</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={config.maxFiles}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      maxFiles: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Dung lượng tối đa (MB/file)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.maxFileSizeMb}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      maxFileSizeMb: Math.max(1, Number(e.target.value) || 20),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Định dạng bài nộp cho phép</label>
              <div className="flex flex-wrap gap-1.5">
                {SUBMISSION_FORMAT_OPTIONS.map((fmt) => {
                  const active = config.allowedFileTypes.includes(fmt);
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => toggleAllowedFormat(fmt)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold uppercase transition-colors ${
                        active
                          ? "border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      .{fmt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border px-3 py-2">
                <span className="font-medium">Cho phép nộp lại trước khi hết hạn</span>
                <input
                  type="checkbox"
                  checked={config.allowResubmission}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, allowResubmission: e.target.checked }))
                  }
                  className="h-4 w-4 accent-violet-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border px-3 py-2">
                <span className="font-medium">Cho phép nộp muộn sau deadline</span>
                <input
                  type="checkbox"
                  checked={config.allowLateSubmission}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      allowLateSubmission: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-violet-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border px-3 py-2">
                <span className="font-medium">
                  Công bố file lời giải cho học sinh sau khi nộp / hết hạn
                </span>
                <input
                  type="checkbox"
                  checked={config.solutionVisibleToStudents}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      solutionVisibleToStudents: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-violet-600"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-4">
            <button
              type="button"
              disabled={!activePreviewFile}
              onClick={() => setShowStudentPreview(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              <Eye className="h-4 w-4" />
              Xem trước trải nghiệm học sinh
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving || files.length === 0}
                onClick={() => void saveDocumentDraft(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2.5 text-sm font-semibold hover:bg-muted disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Lưu nháp
              </button>
              <button
                type="button"
                disabled={saving || files.length === 0}
                onClick={() => void saveDocumentDraft(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Rà soát tài liệu
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Student Experience Preview Modal */}
      {showStudentPreview && activePreviewFile?.signedUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Xem trước màn hình học sinh — {title || "Bài tập tài liệu gốc"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Màn hình hiển thị file đề gốc bên trái (65–70%) và khung nộp bài bên phải
                  (30–35%).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStudentPreview(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid flex-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <DocumentViewer
                  url={activePreviewFile.signedUrl}
                  fileName={activePreviewFile.fileName}
                  mimeType={activePreviewFile.mimeType}
                />
              </div>
              <div className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-4">
                <div className="space-y-1">
                  <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                    Chế độ xem trước
                  </span>
                  <h4 className="text-base font-bold text-foreground">
                    {title || "Bài tập chưa đặt tên"}
                  </h4>
                  {config.isTimed && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600">
                      <Clock className="h-3.5 w-3.5" />
                      Thời gian làm bài: {config.durationMinutes} phút
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-dashed border-border bg-muted/30 p-5 text-center text-xs text-muted-foreground">
                  <Upload className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  Khu vực học sinh kéo thả tối đa {config.maxFiles} file (
                  {config.allowedFileTypes.join(", ")}, ≤ {config.maxFileSizeMb}MB)
                </div>

                <button
                  type="button"
                  disabled
                  className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground opacity-60"
                >
                  Nộp bài làm (Xem trước)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
