"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  DEFAULT_IMPORT_SETTINGS,
  type ExtractionTemplateRecord,
  type ExtractionValidationSummary,
  type ImportSettingsInput,
  type UnclassifiedContentBlock,
} from "@/features/imports/document-types";
import { ExtractionTemplateManager } from "@/components/teacher/extraction-template-manager";
import type {
  HydratedAssignmentDraft,
  HydratedDraftQuestion,
} from "@/lib/classes/draft-types";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import type { RichTextDoc } from "@/types/database";

const ACCEPTED_EXT = ".docx,.doc,.pdf,.txt,.png,.jpg,.jpeg";

function textToRichDoc(text: string): RichTextDoc {
  const lines = text.split(/\r?\n/);
  return {
    type: "doc",
    content: lines.map((line) => ({
      type: "paragraph",
      content: line ? [{ type: "text", text: line }] : [],
    })),
  };
}

export function CreateImportClient({
  classCode,
  className,
  initialDraft,
}: {
  classCode: string;
  className: string;
  initialDraft: HydratedAssignmentDraft | null;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<HydratedAssignmentDraft | null>(initialDraft);
  const [title, setTitle] = useState(initialDraft?.title ?? "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [settings, setSettings] = useState<ImportSettingsInput>(
    initialDraft?.importSettings ?? DEFAULT_IMPORT_SETTINGS
  );

  const [processingStage, setProcessingStage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    typeof initialDraft?.extractionMeta?.notice === "string"
      ? initialDraft.extractionMeta.notice
      : null
  );
  const [showRawText, setShowRawText] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<ExtractionTemplateRecord[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/teacher/extraction-templates")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.templates)) {
          setTemplates(data.templates);
        }
      })
      .catch(() => {
        // Ignore template load failure in offline mode
      });
    return () => {
      active = false;
    };
  }, []);

  const readingGroupMap = useMemo(() => {
    const map = new Map<string, { title: string; passageType: string }>();
    for (const rg of draft?.readingGroups ?? []) {
      map.set(rg.id, { title: rg.title, passageType: rg.passageType });
    }
    return map;
  }, [draft?.readingGroups]);

  const stats = useMemo(() => {
    const qs = draft?.questions ?? [];
    const withAnswer = qs.filter(
      (q) =>
        q.options.some((o) => o.isCorrect) ||
        Object.keys(q.answerKey ?? {}).length > 0
    ).length;
    const needsReview = qs.filter(
      (q) => q.extractionStatus === "needs_review" || q.extractionConfidence === "low"
    ).length;
    return {
      total: qs.length,
      readingGroups: draft?.readingGroups.length ?? 0,
      withAnswer,
      needsReview,
    };
  }, [draft]);

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setError(null);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    }
  };

  const handleRunImport = async (fileOverride?: File | null) => {
    const fileToUpload = fileOverride ?? selectedFile;
    if (!fileToUpload && !draft?.sourceFile) {
      setError("Vui lòng chọn hoặc kéo thả file đề thi (.docx, .doc, .pdf, ảnh) trước.");
      return;
    }

    setError(null);
    setProcessingStage("Đang tải tài liệu lên máy chủ và nhận diện cấu trúc...");

    try {
      let res: Response;
      if (draft && !fileToUpload) {
        // Re-run extraction on already uploaded draft file
        res = await fetch(`/api/teacher/classes/${classCode}/drafts/${draft.id}/extract`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ importSettings: settings }),
        });
      } else if (draft && fileToUpload) {
        const fd = new FormData();
        fd.append("file", fileToUpload);
        fd.append("importSettings", JSON.stringify(settings));
        res = await fetch(`/api/teacher/classes/${classCode}/drafts/${draft.id}/extract`, {
          method: "POST",
          body: fd,
        });
      } else {
        const fd = new FormData();
        fd.append("file", fileToUpload!);
        fd.append("importSettings", JSON.stringify(settings));
        fd.append("title", title.trim());
        res = await fetch(`/api/teacher/classes/${classCode}/drafts`, {
          method: "POST",
          body: fd,
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể trích xuất câu hỏi từ tài liệu.");
      }

      setDraft(data.draft);
      if (data.draft?.title) setTitle(data.draft.title);
      setNotice(data.notice ?? "Đã hoàn tất tách câu hỏi có cấu trúc.");
      setSelectedFile(null);

      if (data.draft?.questions?.length) {
        router.replace(`/teacher/classes/${classCode}/assignments/create/${data.draft.id}/review`);
        return;
      }

      // Update URL cleanly so refreshing keeps draftId without losing extracted items
      if (data.draftId) {
        router.replace(
          `/teacher/classes/${classCode}/assignments/create/import?draftId=${data.draftId}`,
          { scroll: false }
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi khi phân tích file.");
    } finally {
      setProcessingStage(null);
    }
  };

  const updateLocalQuestion = (
    questionId: string,
    updater: (q: HydratedDraftQuestion) => HydratedDraftQuestion
  ) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q) => (q.id === questionId ? { ...updater(q), extractionStatus: "confirmed" } : q)),
          }
        : prev
    );
  };

  const handleMoveQuestion = (idx: number, delta: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.questions.length) return prev;
      const next = [...prev.questions];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        questions: next.map((q, i) => ({ ...q, orderIndex: i })),
      };
    });
  };

  const handleDeleteQuestion = (questionId: string) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions
              .filter((q) => q.id !== questionId)
              .map((q, i) => ({ ...q, orderIndex: i })),
          }
        : prev
    );
  };

  const persistDraftChanges = async (navigateToReview = false) => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/teacher/classes/${classCode}/drafts/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || draft.title,
          importSettings: settings,
          readingGroups: draft.readingGroups,
          questions: draft.questions.map((q, idx) => ({
            id: q.id,
            originalQuestionNumber: q.originalQuestionNumber,
            blankReference: q.blankReference,
            readingGroupId: q.readingGroupId,
            questionType: q.questionType,
            orderIndex: idx,
            promptJson: q.promptJson,
            promptText: q.promptText,
            points: q.points,
            difficulty: q.difficulty,
            options: q.options,
            answerKey: q.answerKey,
            detectedAnswerSource: q.detectedAnswerSource,
            explanationJson: q.explanationJson,
            explanationMedia: q.explanationMedia,
            explanationSource: q.explanationSource,
            explanationConfidence: q.explanationConfidence,
            sourceFile: q.sourceFile,
            sourcePage: q.sourcePage,
            rawOcrText: q.rawOcrText,
            extractionStatus: q.extractionStatus,
            extractionConfidence: q.extractionConfidence,
            metadata: q.metadata,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể lưu kết quả tách câu hỏi.");
      }
      setDraft(data.draft);
      if (navigateToReview) {
        router.push(`/teacher/classes/${classCode}/assignments/create/${draft.id}/review`);
      } else {
        setNotice("Đã lưu mọi chỉnh sửa vào bản nháp trên hệ thống.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu bản nháp.");
    } finally {
      setSaving(false);
    }
  };

  const rawExtractedText =
    typeof draft?.extractionMeta?.rawText === "string"
      ? draft.extractionMeta.rawText
      : "";

  const unclassifiedBlocks = Array.isArray(draft?.extractionMeta?.unclassifiedBlocks)
    ? (draft.extractionMeta.unclassifiedBlocks as UnclassifiedContentBlock[])
    : [];

  const extractionWarnings = Array.isArray(draft?.extractionMeta?.warnings)
    ? draft.extractionMeta.warnings.filter((warning): warning is string => typeof warning === "string")
    : [];
  const validationSummary = (draft?.extractionMeta?.validationSummary ??
    null) as ExtractionValidationSummary | null;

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
            Import câu hỏi từ file — Lớp {className}
          </h1>
          <p className="text-sm text-muted-foreground">
            Tải lên DOCX, DOC, PDF hoặc ảnh chụp đề thi. Hệ thống phân tích cấu trúc
            để tách câu hỏi, phương án, đáp án, lời giải và nhóm bài đọc.
          </p>
        </div>

        {/* 3-Step Import Progress Indicator */}
        <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-medium">
          <span className="rounded-md bg-blue-600 px-2 py-1 text-white">
            1. Import &amp; Tách file
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-1.5 py-1 text-muted-foreground">2. Rà soát &amp; Chỉnh sửa</span>
          <span className="text-muted-foreground">→</span>
          <span className="px-1.5 py-1 text-muted-foreground">3. Xuất bản</span>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Upload & Import Settings Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Upload Area (Left 7 cols) */}
        <div className="space-y-4 rounded-2xl border border-border bg-card p-6 lg:col-span-7">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              Tiêu đề bài tập (tùy chọn khi tải lên)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Đề kiểm tra Tiếng Anh Giữa kỳ 1..."
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0] ?? null;
              handleFileSelect(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragActive
                ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30"
                : "border-border bg-muted/20 hover:border-blue-400"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_EXT}
              className="hidden"
              onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
            />
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
              <FileUp className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Kéo thả file đề thi vào đây hoặc nhấn để chọn tệp
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Hỗ trợ: DOCX, DOC, PDF, TXT, PNG, JPG, JPEG (tối đa 50MB)
            </p>
            {(selectedFile || draft?.sourceFile) && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                <FileText className="h-4 w-4" />
                <span>
                  {selectedFile
                    ? `Đã chọn: ${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)`
                    : `File hiện tại: ${draft?.sourceFile?.fileName}`}
                </span>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFile(null);
                    }}
                    className="ml-1 rounded p-0.5 hover:bg-blue-200/70 dark:hover:bg-blue-900"
                    title="Xóa tệp đã chọn"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {processingStage ? (
              <div className="inline-flex items-center gap-2 text-sm font-medium text-blue-600">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{processingStage}</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                Không tự đoán đáp án nếu tài liệu không cung cấp đáp án.
              </span>
            )}

            <div className="flex items-center gap-2">
              {draft?.sourceFile && (
                <button
                  type="button"
                  disabled={Boolean(processingStage)}
                  onClick={() => void handleRunImport(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  Chạy lại phân tích
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(processingStage) || (!selectedFile && !draft?.sourceFile)}
                onClick={() => void handleRunImport()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {processingStage ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )}
                {draft ? "Phân tích lại file" : "Tải lên & Tách câu hỏi"}
              </button>
            </div>
          </div>
        </div>

        {/* Import Settings (Right 5 cols) */}
        <div className="space-y-4 rounded-2xl border border-border bg-card p-6 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <SlidersHorizontal className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-semibold text-foreground">
              Phương thức &amp; Cấu hình trích xuất
            </h2>
          </div>

          {/* Method A vs Method B */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({ ...s, extractionMethod: "automatic" }))
              }
              className={`rounded-xl border p-2.5 text-left transition-colors ${
                (settings.extractionMethod ?? "automatic") === "automatic"
                  ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/40"
                  : "border-border hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold">Tự động nhận diện</span>
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  Mặc định
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Nền xanh dương đánh dấu đáp án. Nền vàng dưới các phương án mở đầu phần giải thích.
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({ ...s, extractionMethod: "template" }))
              }
              className={`rounded-xl border p-2.5 text-left transition-colors ${
                settings.extractionMethod === "template"
                  ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
                  : "border-border hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                <span className="text-xs font-semibold">Theo mẫu cấu trúc</span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Dùng mẫu gợi ý cá nhân (tự dự phòng nếu không khớp).
              </p>
            </button>
          </div>

          {settings.extractionMethod === "template" && (
            <ExtractionTemplateManager
              templates={templates}
              selectedTemplateId={settings.templateId ?? null}
              onSelectTemplate={(id) =>
                setSettings((s) => ({ ...s, templateId: id }))
              }
              onTemplatesChange={setTemplates}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                PDF từ trang (tùy chọn)
              </label>
              <input
                type="number"
                min={1}
                placeholder="1"
                value={settings.pdfPageStart ?? ""}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    pdfPageStart: e.target.value ? Number(e.target.value) : null,
                  }))
                }
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                PDF đến trang (tùy chọn)
              </label>
              <input
                type="number"
                min={1}
                placeholder="Tất cả"
                value={settings.pdfPageEnd ?? ""}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    pdfPageEnd: e.target.value ? Number(e.target.value) : null,
                  }))
                }
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            {[
              {
                key: "detectOptions" as const,
                label: "Tự nhận diện phương án A, B, C, D",
              },
              {
                key: "extractAnswerKeys" as const,
                label: "Nhận diện đáp án (tô màu, gạch chân, bảng cuối)",
              },
              {
                key: "extractExplanations" as const,
                label: "Tách lời giải chi tiết (Lời giải:, nền vàng...)",
              },
              {
                key: "detectReadingGroups" as const,
                label: "Nhận diện nhóm Bài đọc hiểu & Cloze Test",
              },
              {
                key: "extractImagesAndTables" as const,
                label: "Giữ hình ảnh và bảng biểu trong câu hỏi",
              },
              {
                key: "detectMath" as const,
                label: "Chuyển công thức Toán (OMML/LaTeX)",
              },
              {
                key: "enableOcr" as const,
                label: "Bật OCR cho file ảnh / PDF scan (nếu có provider)",
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 hover:bg-muted/30"
              >
                <span className="text-xs font-medium text-foreground">
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(settings[item.key])}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      [item.key]: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Extraction Result */}
      {draft && (
        <section className="space-y-5 rounded-2xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground">
                Kết quả phân tích có cấu trúc
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>
                  Tổng câu hỏi: <strong className="text-foreground">{stats.total}</strong>
                </span>
                <span>•</span>
                <span>
                  Nhóm bài đọc:{" "}
                  <strong className="text-foreground">{stats.readingGroups}</strong>
                </span>
                <span>•</span>
                <span>
                  Đã có đáp án:{" "}
                  <strong className="text-blue-600">{stats.withAnswer}</strong>
                </span>
                <span>•</span>
                <span>
                  Cần rà soát:{" "}
                  <strong className="text-amber-600">{stats.needsReview}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {rawExtractedText && (
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted"
                >
                  <Eye className="h-4 w-4" />
                  {showRawText ? "Ẩn văn bản gốc" : "Đối chiếu văn bản gốc"}
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void persistDraftChanges(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Lưu tạm kết quả
              </button>
              <button
                type="button"
                disabled={saving || draft.questions.length === 0}
                onClick={() => void persistDraftChanges(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                Tiếp tục tới trang Rà soát &amp; Chỉnh sửa
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {showRawText && rawExtractedText && (
            <div className="max-h-72 overflow-y-auto rounded-xl border border-border bg-muted/40 p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Văn bản gốc trích xuất từ tài liệu
              </p>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground">
                {rawExtractedText}
              </pre>
            </div>
          )}

          {(validationSummary || unclassifiedBlocks.length > 0 || extractionWarnings.length > 0) && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
              <div className="flex flex-wrap items-center gap-3 font-medium text-amber-900 dark:text-amber-200">
                <span>{draft.questions.length} câu hỏi</span>
                <span>{draft.readingGroups.length} đề bài chung</span>
                <span>{draft.questions.filter((q) => q.options.some((option) => option.isCorrect)).length} câu có phương án đúng</span>
                <span>{draft.questions.filter((q) => q.options.length > 0 && !q.options.some((option) => option.isCorrect)).length} câu chưa xác định phương án đúng</span>
                <span>{draft.questions.filter((q) => q.explanationJson).length} câu có giải thích</span>
                <span>{draft.questions.filter((q) => q.extractionStatus === "needs_review").length} câu cần kiểm tra</span>
                <span>{extractionWarnings.filter((w) => w.startsWith("UNMATCHED_BLANK")).length} chỗ trống chưa liên kết</span>
                {validationSummary?.orderingQuestionsCount ? (
                  <span>• {validationSummary.orderingQuestionsCount} câu sắp xếp</span>
                ) : null}
                {validationSummary?.clozeQuestionsCount ? (
                  <span>• {validationSummary.clozeQuestionsCount} câu điền khuyết (Cloze)</span>
                ) : null}
                {validationSummary?.missingOptionsCount ? (
                  <span className="text-rose-700 dark:text-rose-300">
                    • {validationSummary.missingOptionsCount} câu thiếu phương án
                  </span>
                ) : null}
                {unclassifiedBlocks.length > 0 && (
                  <span>
                    • {unclassifiedBlocks.length} đoạn chưa phân loại (được giữ lại để xử lý ở bước Rà soát)
                  </span>
                )}
              </div>
            </div>
          )}

          {extractionWarnings.length > 0 && (
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-amber-700 dark:text-amber-300">
              {extractionWarnings.map((warning, index) => <li key={index}>{warning}</li>)}
            </ul>
          )}

          {/* Reading Groups Overview */}
          {draft.readingGroups.length > 0 && (
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <BookOpen className="h-4 w-4 text-indigo-600" />
                Nhóm ngữ liệu / Bài đọc hiểu ({draft.readingGroups.length})
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {draft.readingGroups.map((rg) => (
                  <div
                    key={rg.id}
                    className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-indigo-950 dark:text-indigo-200">
                        {rg.title}
                      </span>
                      <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200">
                        {rg.passageType}
                      </span>
                    </div>
                    {rg.instructions && (
                      <p className="mb-2 text-xs italic text-muted-foreground">
                        {rg.instructions}
                      </p>
                    )}
                    <div className="max-h-36 overflow-y-auto rounded-lg bg-background/80 p-2.5 text-xs">
                      <RichTextRenderer
                        doc={rg.passageContent}
                        fallbackText={rg.passageText}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Separated Supplementary Notes (Vocabulary / Translations) */}
          {(() => {
            const sup = draft.extractionMeta?.supplementaryNotes as
              | { vocabularyNotes?: string[]; translations?: string[] }
              | undefined;
            const vocab = sup?.vocabularyNotes ?? [];
            const trans = sup?.translations ?? [];
            if (vocab.length === 0 && trans.length === 0) return null;
            return (
              <div className="grid gap-3 md:grid-cols-2">
                {vocab.length > 0 && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
                    <p className="mb-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                      Từ vựng đã tách riêng ({vocab.length} mục) — không gộp thành câu hỏi
                    </p>
                    <p className="line-clamp-4 whitespace-pre-wrap text-muted-foreground">
                      {vocab.join("\n")}
                    </p>
                  </div>
                )}
                {trans.length > 0 && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 text-xs dark:border-sky-900 dark:bg-sky-950/20">
                    <p className="mb-1.5 font-semibold text-sky-900 dark:text-sky-200">
                      Bản dịch tiếng Việt đã tách riêng — chỉ hiển thị cho giáo viên
                    </p>
                    <p className="line-clamp-4 whitespace-pre-wrap text-muted-foreground">
                      {trans.join("\n")}
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {Array.isArray(draft.extractionMeta?.unmatchedOptionSets) &&
            draft.extractionMeta.unmatchedOptionSets.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                <p className="font-semibold">
                  Có {(draft.extractionMeta.unmatchedOptionSets as unknown[]).length} bộ
                  phương án chưa ghép tự động chắc chắn — bấm &quot;Tiếp tục tới trang Rà
                  soát&quot; để kiểm tra và gán trực tiếp vào đúng câu hỏi.
                </p>
              </div>
            )}

          {/* Extracted Questions List */}
          {draft.questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              Chưa phát hiện được câu hỏi nào từ tệp này. Hãy thử điều chỉnh cấu hình ở
              trên hoặc nhấn &quot;Phân tích lại&quot;.
            </div>
          ) : (
            <div className="space-y-4">
              {draft.questions.map((q, idx) => {
                const warnings = Array.isArray(q.metadata?.warnings)
                  ? (q.metadata.warnings as string[])
                  : [];
                const groupInfo = q.readingGroupId
                  ? readingGroupMap.get(q.readingGroupId)
                  : null;
                const isEditing = editingQuestionId === q.id;

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-border bg-background p-4 shadow-xs"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-bold text-foreground">
                          {`Câu ${idx + 1}`}
                        </span>
                        {q.blankReference && (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            Chỗ trống {q.blankReference}
                          </span>
                        )}
                        {groupInfo && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            <BookOpen className="h-3 w-3" />
                            {groupInfo.title}
                          </span>
                        )}
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                            q.extractionConfidence === "high"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : q.extractionConfidence === "medium"
                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                          }`}
                        >
                          {q.extractionConfidence === "high"
                            ? "Tin cậy cao"
                            : q.extractionConfidence === "medium"
                            ? "Tin cậy trung bình"
                            : "Cần kiểm tra"}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {q.points} điểm
                          {q.sourcePage ? ` · Trang ${q.sourcePage}` : ""}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveQuestion(idx, -1)}
                          disabled={idx === 0}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
                          title="Đưa lên"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveQuestion(idx, 1)}
                          disabled={idx === draft.questions.length - 1}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
                          title="Đưa xuống"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingQuestionId(isEditing ? null : q.id)
                          }
                          className={`rounded-md p-1.5 hover:bg-muted ${
                            isEditing ? "text-blue-600" : "text-muted-foreground"
                          }`}
                          title="Chỉnh sửa nhanh"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuestion(q.id)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="Xóa câu hỏi"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {warnings.length > 0 && (
                      <div className="mb-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                        {warnings.map((w, wIdx) => (
                          <div key={wIdx} className="flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/20 p-3 dark:border-blue-900">
                        <div className="space-y-1">
                          <label className="text-xs font-medium">Nội dung câu hỏi</label>
                          <textarea
                            rows={3}
                            value={q.promptText}
                            onChange={(e) => {
                              const nextText = e.target.value;
                              updateLocalQuestion(q.id, (prevQ) => ({
                                ...prevQ,
                                promptText: nextText,
                                promptJson: textToRichDoc(nextText),
                                extractionStatus: "confirmed",
                              }));
                            }}
                            className="w-full rounded-lg border border-border bg-background p-2 text-sm"
                          />
                        </div>

                        {q.options.length > 0 && (
                          <div className="space-y-1.5">
                            <label className="text-xs font-medium">
                              Phương án (tích chọn đáp án đúng)
                            </label>
                            {q.options.map((opt, oIdx) => (
                              <div key={opt.id || oIdx} className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={opt.isCorrect}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    updateLocalQuestion(q.id, (prevQ) => ({
                                      ...prevQ,
                                      options: prevQ.options.map((o, i) => {
                                        if (prevQ.questionType === "single_choice") {
                                          return { ...o, isCorrect: i === oIdx ? checked : false };
                                        }
                                        return i === oIdx ? { ...o, isCorrect: checked } : o;
                                      }),
                                      extractionStatus: "confirmed",
                                    }));
                                  }}
                                  className="h-4 w-4 accent-blue-600"
                                />
                                <span className="w-6 text-xs font-bold">{opt.label}.</span>
                                <input
                                  type="text"
                                  value={opt.contentText}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateLocalQuestion(q.id, (prevQ) => ({
                                      ...prevQ,
                                      options: prevQ.options.map((o, i) =>
                                        i === oIdx
                                          ? {
                                              ...o,
                                              contentText: val,
                                              contentJson: textToRichDoc(val),
                                            }
                                          : o
                                      ),
                                    }));
                                  }}
                                  className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm"
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div className="space-y-1">
                            <label className="text-xs font-medium">Điểm số</label>
                            <input
                              type="number"
                              min={0.25}
                              step={0.25}
                              value={q.points}
                              onChange={(e) =>
                                updateLocalQuestion(q.id, (prevQ) => ({
                                  ...prevQ,
                                  points: Number(e.target.value) || 1,
                                }))
                              }
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-2">
                            <label className="text-xs font-medium">Giải thích</label>
                            <textarea
                              rows={2}
                              value={q.explanationText}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateLocalQuestion(q.id, (prevQ) => ({
                                  ...prevQ,
                                  explanationText: val,
                                  explanationJson: val.trim() ? textToRichDoc(val) : null,
                                }));
                              }}
                              className="w-full rounded-lg border border-border bg-background p-2 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="text-sm leading-relaxed text-foreground">
                          <RichTextRenderer
                            doc={q.promptJson}
                            fallbackText={q.promptText}
                          />
                        </div>

                        {q.options.length > 0 && (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt, oIdx) => (
                              <div
                                key={opt.id || oIdx}
                                className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
                                  opt.isCorrect
                                    ? "border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-100"
                                    : "border-border bg-card text-foreground"
                                }`}
                              >
                                <div className="flex items-start gap-2">
                                  <span className="font-bold">{opt.label}.</span>
                                  <RichTextRenderer
                                    doc={opt.contentJson}
                                    fallbackText={opt.contentText}
                                  />
                                </div>
                                {opt.isCorrect && (
                                  <span className="shrink-0 rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                                    ✓ Đáp án đúng
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {(q.explanationJson || q.explanationText) && (
                          <div className="rounded-lg border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
                            <div className="mb-1 flex items-center gap-2">
                              <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-800 dark:text-amber-100">
                                Giải thích
                              </span>
                              {q.explanationSource && (
                                <span className="text-[11px] text-amber-800/80 dark:text-amber-300">
                                  ({q.explanationSource})
                                </span>
                              )}
                            </div>
                            <RichTextRenderer
                              doc={q.explanationJson}
                              fallbackText={q.explanationText}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
