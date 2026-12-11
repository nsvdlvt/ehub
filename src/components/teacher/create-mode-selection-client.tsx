"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  FileSpreadsheet,
  FileUp,
  FolderOpen,
  PenTool,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { DraftSummaryRow } from "@/lib/classes/draft-types";
import type { CreationMode } from "@/types/database";

const MODE_LABELS: Record<CreationMode, string> = {
  interactive_import: "Tách câu hỏi từ file",
  interactive_manual: "Tạo câu hỏi thủ công",
  original_document: "Giao bài bằng file gốc",
};

function getResumePath(classCode: string, draft: DraftSummaryRow): string {
  if (draft.creationMode === "original_document") {
    return `/teacher/classes/${classCode}/assignments/create/${draft.id}/document-review`;
  }
  if (draft.questionCount > 0) {
    return `/teacher/classes/${classCode}/assignments/create/${draft.id}/review`;
  }
  if (draft.creationMode === "interactive_import") {
    return `/teacher/classes/${classCode}/assignments/create/import?draftId=${draft.id}`;
  }
  return `/teacher/classes/${classCode}/assignments/create/manual?draftId=${draft.id}`;
}

export function CreateModeSelectionClient({
  classCode,
  className,
  subjectName,
  academicYear,
  recentDrafts,
}: {
  classCode: string;
  className: string;
  subjectName?: string | null;
  academicYear?: string | null;
  recentDrafts: DraftSummaryRow[];
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftSummaryRow[]>(recentDrafts);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDeleteDraft = async (draftId: string) => {
    setDeletingId(draftId);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/drafts/${draftId}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setDrafts((prev) => prev.filter((d) => d.id !== draftId));
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 py-2">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <Link
            href={`/teacher/classes/${classCode}/assignments`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách bài tập lớp
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Tạo bài tập mới cho lớp {className}
          </h1>
          <p className="text-sm text-muted-foreground">
            {subjectName ? `${subjectName} · ` : ""}
            {academicYear ? `Năm học ${academicYear} · ` : ""}
            Chọn một trong ba quy trình độc lập dưới đây để bắt đầu soạn thảo và giao bài.
          </p>
        </div>
      </div>

      {/* Three Independent Mode Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        {/* MODE 1: Import Questions from File */}
        <Link
          href={`/teacher/classes/${classCode}/assignments/create/import`}
          className="group relative flex flex-col justify-between rounded-2xl border-2 border-border bg-card p-6 shadow-sm transition-all hover:-translate-y-1 hover:border-blue-500 hover:shadow-lg"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white dark:bg-blue-950/60 dark:text-blue-400">
                <FileUp className="h-6 w-6" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5" />
                Tự động phân tích
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Chế độ 1 · Import Questions from File
              </p>
              <h2 className="text-xl font-bold text-foreground">
                Tách câu hỏi từ file
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Upload file Word (.docx, .doc), PDF hoặc hình ảnh. Tự động nhận diện
                từng câu hỏi, phương án A–D, đáp án đúng, lời giải và nhóm bài đọc hiểu.
              </p>
            </div>

            <ul className="space-y-1.5 border-t border-border/60 pt-4 text-xs text-muted-foreground">
              <li>• Hỗ trợ DOCX, DOC, PDF, PNG, JPG, JPEG</li>
              <li>• Tự tách bài đọc hiểu (Reading Passage &amp; Cloze Test)</li>
              <li>• Giữ nguyên bảng biểu, hình ảnh và công thức toán</li>
            </ul>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-sm font-semibold text-blue-600 dark:text-blue-400">
            <span>Chọn quy trình Import</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>

        {/* MODE 2: Create Questions Manually */}
        <Link
          href={`/teacher/classes/${classCode}/assignments/create/manual`}
          className="group relative flex flex-col justify-between rounded-2xl border-2 border-border bg-card p-6 shadow-sm transition-all hover:-translate-y-1 hover:border-emerald-500 hover:shadow-lg"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-colors group-hover:bg-emerald-600 group-hover:text-white dark:bg-emerald-950/60 dark:text-emerald-400">
                <PenTool className="h-6 w-6" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                Soạn thảo chuyên sâu
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Chế độ 2 · Create Questions Manually
              </p>
              <h2 className="text-xl font-bold text-foreground">
                Tạo câu hỏi thủ công
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Không gian soạn thảo 3 cột độc lập với Rich Text, công thức KaTeX,
                9 dạng câu hỏi và công cụ nhập nhanh theo cú pháp chuẩn.
              </p>
            </div>

            <ul className="space-y-1.5 border-t border-border/60 pt-4 text-xs text-muted-foreground">
              <li>• Kéo thả sắp xếp thứ tự câu hỏi trực tiếp</li>
              <li>• Hỗ trợ Rich Text, KaTeX, bảng, ảnh, copy từ Word</li>
              <li>• Nhập nhanh bằng cú pháp Câu 1: ... ANSWER: A</li>
            </ul>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            <span>Mở trình soạn thảo câu hỏi</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>

        {/* MODE 3: Original Document Assignment */}
        <Link
          href={`/teacher/classes/${classCode}/assignments/create/document`}
          className="group relative flex flex-col justify-between rounded-2xl border-2 border-border bg-card p-6 shadow-sm transition-all hover:-translate-y-1 hover:border-violet-500 hover:shadow-lg"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-50 text-violet-600 transition-colors group-hover:bg-violet-600 group-hover:text-white dark:bg-violet-950/60 dark:text-violet-400">
                <FileSpreadsheet className="h-6 w-6" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                Nguyên bản 100%
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Chế độ 3 · Original Document Assignment
              </p>
              <h2 className="text-xl font-bold text-foreground">
                Giao bài bằng file gốc
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Giữ nguyên font chữ, bố cục, bảng và công thức từ PDF, DOCX, PPTX,
                XLSX. Học sinh xem trực tiếp đề gốc và tải file bài làm lên.
              </p>
            </div>

            <ul className="space-y-1.5 border-t border-border/60 pt-4 text-xs text-muted-foreground">
              <li>• Không chuyển đổi file sang HTML câu hỏi</li>
              <li>• Kèm khu vực Upload lời giải chi tiết riêng biệt</li>
              <li>• Cấu hình định dạng, dung lượng và số file học sinh nộp</li>
            </ul>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-sm font-semibold text-violet-600 dark:text-violet-400">
            <span>Tạo bài bằng file gốc</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>
      </div>

      {/* Recent Saved Drafts */}
      {drafts.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-base font-semibold text-foreground">
                Bản nháp đã lưu gần đây trong lớp
              </h2>
            </div>
            <span className="text-xs text-muted-foreground">
              {drafts.length} bản nháp
            </span>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border">
            {drafts.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">{d.title}</span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {MODE_LABELS[d.creationMode]}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                        d.status === "published"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                      }`}
                    >
                      {d.status === "published" ? "Đã xuất bản" : "Đang soạn thảo"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Cập nhật:{" "}
                      {new Date(d.updatedAt).toLocaleString("vi-VN", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                    {d.creationMode === "original_document" ? (
                      <span>{d.fileCount} tệp đính kèm</span>
                    ) : (
                      <span>{d.questionCount} câu hỏi</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={getResumePath(classCode, d)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    Tiếp tục
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {d.status === "draft" && (
                    <button
                      type="button"
                      disabled={deletingId === d.id}
                      onClick={() => void handleDeleteDraft(d.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-destructive hover:text-destructive disabled:opacity-50"
                      title="Xóa bản nháp"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
