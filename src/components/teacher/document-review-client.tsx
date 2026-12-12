"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Paperclip,
  ShieldCheck,
} from "lucide-react";
import { DocumentViewer } from "@/components/documents/document-viewer";
import type { HydratedAssignmentDraft } from "@/lib/classes/draft-types";
import type { AssignmentDraftFileItem } from "@/types/database";

export function DocumentReviewClient({
  classCode,
  className,
  draft,
}: {
  classCode: string;
  className: string;
  draft: HydratedAssignmentDraft;
}) {
  const allViewableFiles: Array<AssignmentDraftFileItem & { groupLabel: string }> = [
    ...draft.filesJson.map((f) => ({
      ...f,
      groupLabel:
        f.fileRole === "original_document" ? "Đề bài chính" : "Tệp đính kèm",
    })),
    ...(draft.solutionFile
      ? [{ ...draft.solutionFile, groupLabel: "Lời giải chi tiết" }]
      : []),
  ];

  const [selectedFileId, setSelectedFileId] = useState<string>(
    allViewableFiles[0]?.id ?? ""
  );
  const [studentPreviewMode, setStudentPreviewMode] = useState(false);

  const visibleFiles = studentPreviewMode
    ? allViewableFiles.filter((f) => f.fileRole !== "solution_file")
    : allViewableFiles;

  const activeFile =
    visibleFiles.find((f) => f.id === selectedFileId) ?? visibleFiles[0] ?? null;

  const cfg = draft.configJson;
  const mainDocs = draft.filesJson.filter((f) => f.fileRole === "original_document");
  const supportingDocs = draft.filesJson.filter(
    (f) => f.fileRole !== "original_document"
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <Link
            href={`/teacher/classes/${classCode}/assignments/create/document?draftId=${draft.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại chỉnh sửa tài liệu gốc
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Rà soát bài tập tài liệu gốc — {draft.title || "Chưa đặt tên"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Lớp {className} · Kiểm tra chất lượng hiển thị file gốc và cấu hình nộp bài
            của học sinh trước khi xuất bản.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-medium">
          <span className="px-1.5 py-1 text-muted-foreground">
            1. Tải tài liệu &amp; Cấu hình
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="rounded-md bg-violet-600 px-2 py-1 text-white">
            2. Rà soát tài liệu
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-1.5 py-1 text-muted-foreground">3. Xuất bản</span>
        </div>
      </div>

      {/* Left: Document Viewer | Right: Information & Submission Settings */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6 lg:min-w-0 lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3">
            <div className="flex flex-wrap gap-1.5">
              {visibleFiles.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFileId(f.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeFile?.id === f.id
                      ? "bg-violet-600 text-white"
                      : "border border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span className="max-w-[180px] truncate">{f.fileName}</span>
                  <span className="opacity-75">({f.groupLabel})</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setStudentPreviewMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                studentPreviewMode
                  ? "border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                  : "border-border hover:bg-muted"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {studentPreviewMode ? "Đang xem như học sinh" : "Xem trước như học sinh"}
            </button>
          </div>

          {activeFile?.signedUrl ? (
            <DocumentViewer
              url={activeFile.signedUrl}
              fileName={activeFile.fileName}
              mimeType={activeFile.mimeType}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
              Không có tệp hiển thị hoặc đường dẫn xem trước đã hết hạn.
            </div>
          )}
        </div>

        {/* Right Info & Submission Rules */}
        <aside className="space-y-5 rounded-2xl border border-border bg-card p-5 lg:col-span-6 lg:min-w-0 lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto">
          <div className="space-y-1 border-b border-border pb-3">
            <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Tài liệu gốc nguyên bản
            </span>
            <h2 className="text-lg font-bold text-foreground">
              {draft.title || "Bài tập chưa đặt tên"}
            </h2>
            {draft.description && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {draft.description}
              </p>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <p className="mb-1.5 font-semibold text-foreground">
                Tệp đề bài chính ({mainDocs.length})
              </p>
              {mainDocs.map((f) => (
                <div key={f.id} className="truncate text-muted-foreground">
                  • {f.fileName}
                </div>
              ))}
            </div>

            {supportingDocs.length > 0 && (
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="mb-1.5 flex items-center gap-1 font-semibold text-foreground">
                  <Paperclip className="h-3.5 w-3.5" />
                  Tài liệu bổ trợ ({supportingDocs.length})
                </p>
                {supportingDocs.map((f) => (
                  <div key={f.id} className="truncate text-muted-foreground">
                    • {f.fileName}
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
              <p className="mb-1 flex items-center gap-1 font-semibold text-foreground">
                <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                File lời giải chi tiết
              </p>
              <p className="text-muted-foreground">
                {draft.solutionFile
                  ? `${draft.solutionFile.fileName} (${
                      cfg.solutionVisibleToStudents
                        ? "Công bố sau khi nộp/hết hạn"
                        : "Chỉ giáo viên xem"
                    })`
                  : "Chưa đính kèm file lời giải riêng."}
              </p>
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4 text-xs">
            <h3 className="font-semibold text-foreground">
              Cấu hình nộp bài của học sinh
            </h3>
            <div className="space-y-1.5 text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Thời gian làm bài:</span>
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {cfg.isTimed ? `${cfg.durationMinutes} phút` : "Không giới hạn"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Deadline:</span>
                <span className="font-medium text-foreground">
                  {cfg.dueAt
                    ? new Date(cfg.dueAt).toLocaleString("vi-VN", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })
                    : "Chưa đặt"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Giới hạn file nộp:</span>
                <span className="font-medium text-foreground">
                  Tối đa {cfg.maxFiles} file (≤ {cfg.maxFileSizeMb}MB)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Định dạng chấp nhận:</span>
                <span className="font-medium uppercase text-foreground">
                  {cfg.allowedFileTypes.join(", ")}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Nộp lại / Nộp muộn:</span>
                <span className="font-medium text-foreground">
                  {cfg.allowResubmission ? "Cho phép nộp lại" : "1 lần"} ·{" "}
                  {cfg.allowLateSubmission ? "Cho nộp muộn" : "Đóng đúng hạn"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Sẵn sàng để lưu nháp hoặc xuất bản cho học sinh lớp {className}.</span>
          </div>

          <div className="space-y-2 pt-2">
            <Link
              href={`/teacher/classes/${classCode}/assignments/create/${draft.id}/publish`}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              Tiếp tục tới Xuất bản
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href={`/teacher/classes/${classCode}/assignments/create/document?draftId=${draft.id}`}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              Chỉnh sửa lại tài liệu &amp; cấu hình
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
