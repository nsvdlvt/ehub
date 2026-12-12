"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Check, Edit3, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { DocumentViewer } from "@/components/documents/document-viewer";
import type { RichTextDoc } from "@/types/database";

export interface ExamContentQuestionItem {
  id: string;
  displayOrder: number;
  questionType: string;
  promptText: string;
  promptJson: RichTextDoc | null;
  explanationJson: RichTextDoc | null;
  pointsDisplay: string;
  readingGroup: {
    id: string;
    title: string | null;
    instructions: string | null;
    passageContent: RichTextDoc | null;
    passageText: string | null;
  } | null;
  options: Array<{
    id: string;
    label: string;
    contentText: string;
    contentJson: RichTextDoc | null;
    isCorrect: boolean;
  }>;
}

export interface OriginalDocumentPreviewItem {
  id: string;
  fileName: string;
  mimeType: string;
  signedUrl: string;
}

function formatQuestionStemDisplay(promptText: string): string {
  const t = (promptText ?? "").trim();
  if (/^(Question|Câu)\s+\d+$/i.test(t)) return `${t}:`;
  return t;
}

export function AssignmentExamContentPanel({
  classCode,
  assignmentId,
  questions,
  documentFiles,
  instructions,
}: {
  classCode: string;
  assignmentId: string;
  questions: ExamContentQuestionItem[];
  documentFiles: OriginalDocumentPreviewItem[];
  instructions: string | null;
}) {
  const router = useRouter();
  const [openingEditor, setOpeningEditor] = useState(false);

  const handleOpenEditor = async () => {
    if (openingEditor) return;
    setOpeningEditor(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/assignments/${assignmentId}/edit-draft`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok || !json.href) {
        toast.error(json.error ?? "Không thể mở trình chỉnh sửa");
        return;
      }
      router.push(json.href);
    } finally {
      setOpeningEditor(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#e2e4e8] bg-white px-4 py-3">
        <p className="text-[13px] text-[#64748b]">
          Hiển thị đề bài hoàn chỉnh hiện tại. Mọi chỉnh sửa đề sẽ tạo phiên bản mới để bảo toàn bài học sinh đã nộp.
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            asChild
            className="h-8 rounded-[6px] border-[#e2e4e8] text-[12.5px]"
          >
            <Link href={`/teacher/classes/${classCode}/assignments/${assignmentId}?tab=exam&preview=1`}>
              <Play className="h-3.5 w-3.5 text-[#2188db]" />
              Làm thử như học sinh
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleOpenEditor}
            disabled={openingEditor}
            className="h-8 rounded-[6px] bg-[#2188db] text-[12.5px] hover:bg-[#2563eb]"
          >
            {openingEditor ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Edit3 className="h-3.5 w-3.5" />
            )}
            Chỉnh sửa đề bài
          </Button>
        </div>
      </div>

      {instructions ? (
        <div className="rounded-[6px] border border-[#e2e4e8] bg-[#f8fafc] p-4 text-[13.5px] text-[#334155]">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-[#858585]">
            Hướng dẫn chung
          </p>
          <p className="whitespace-pre-wrap">{instructions}</p>
        </div>
      ) : null}

      {documentFiles.length > 0 && questions.length === 0 ? (
        <div className="space-y-4">
          {documentFiles.map((file) => (
            <div key={file.id} className="rounded-[6px] border border-[#e2e4e8] bg-white p-3">
              <p className="mb-2 text-[13px] font-semibold text-[#1e293b]">
                {file.fileName}
              </p>
              <DocumentViewer
                url={file.signedUrl}
                fileName={file.fileName}
                mimeType={file.mimeType}
              />
            </div>
          ))}
        </div>
      ) : null}

      <div className="space-y-4">
        {questions.map((q, idx) => {
          const prevGroupId = idx > 0 ? questions[idx - 1]?.readingGroup?.id ?? null : null;
          const showGroupHeader = Boolean(
            q.readingGroup && q.readingGroup.id !== prevGroupId
          );

          return (
            <div key={q.id} className="space-y-3">
              {showGroupHeader && q.readingGroup ? (
                <div className="rounded-[6px] border border-[#2188db]/30 bg-[#f0f7fc] p-4">
                  <div className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#2188db]">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{q.readingGroup.title || "Đề bài chung"}</span>
                  </div>
                  {q.readingGroup.instructions ? (
                    <p className="mb-2 text-[13px] font-medium text-[#1e293b]">
                      {q.readingGroup.instructions}
                    </p>
                  ) : null}
                  <div className="text-[13.5px] leading-relaxed text-[#334155]">
                    <RichTextRenderer
                      doc={q.readingGroup.passageContent}
                      fallbackText={q.readingGroup.passageText ?? ""}
                    />
                  </div>
                </div>
              ) : null}

              <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[#2188db]">
                    Câu {q.displayOrder}
                  </span>
                  <span className="rounded bg-[#f1f5f9] px-2 py-0.5 text-[11.5px] font-medium text-[#475569]">
                    {q.pointsDisplay} điểm
                  </span>
                </div>

                <div className="mb-3 text-[14px] leading-relaxed text-[#1e293b]">
                  <RichTextRenderer
                    doc={q.promptJson}
                    fallbackText={formatQuestionStemDisplay(q.promptText)}
                  />
                </div>

                {q.options.length > 0 ? (
                  <div className="divide-y divide-[#e2e4e8] rounded-[6px] border border-[#e2e4e8]">
                    {q.options.map((opt, oIdx) => {
                      const letter = opt.label || String.fromCharCode(65 + oIdx);
                      return (
                        <div
                          key={opt.id}
                          className={
                            opt.isCorrect
                              ? "flex items-center justify-between gap-3 bg-[#f0fdf4] px-3 py-2 text-[13.5px]"
                              : "flex items-center justify-between gap-3 bg-white px-3 py-2 text-[13.5px]"
                          }
                        >
                          <div className="flex min-w-0 items-baseline gap-2.5">
                            <span
                              className={
                                opt.isCorrect
                                  ? "font-semibold text-[#169447]"
                                  : "font-semibold text-[#475569]"
                              }
                            >
                              {letter}.
                            </span>
                            <div className="min-w-0 flex-1 text-[#1e293b]">
                              <RichTextRenderer
                                doc={opt.contentJson}
                                fallbackText={opt.contentText}
                              />
                            </div>
                          </div>
                          {opt.isCorrect ? (
                            <Check className="h-4 w-4 shrink-0 text-[#169447]" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {q.explanationJson ? (
                  <div className="mt-3 rounded-[6px] border border-[#e2e4e8] bg-[#fffbeb] p-3 text-[13px] text-[#334155]">
                    <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-[#b45309]">
                      Giải thích
                    </p>
                    <RichTextRenderer doc={q.explanationJson} />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
