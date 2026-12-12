"use client";

import { ExternalLink, FileText, Video, Volume2 } from "lucide-react";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import type { RichTextDoc } from "@/types/database";

export interface SolutionQuestionItem {
  id: string;
  displayOrder: number;
  correctLabelSummary: string;
  explanationJson: RichTextDoc | null;
  solutionVideoUrl: string | null;
}

export interface SignedAssetFile {
  id: string;
  fileName: string;
  fileRole: string;
  signedUrl: string;
}

export function AssignmentSolutionsPanel({
  questions,
  solutionFiles,
  audioFiles,
  solutionVideoUrl,
}: {
  questions: SolutionQuestionItem[];
  solutionFiles: SignedAssetFile[];
  audioFiles: SignedAssetFile[];
  solutionVideoUrl: string | null;
}) {
  const safeVideo =
    solutionVideoUrl && /^https?:\/\//i.test(solutionVideoUrl.trim())
      ? solutionVideoUrl.trim()
      : null;

  return (
    <div className="space-y-5">
      {/* Full Assignment Solutions & Audio */}
      {(solutionFiles.length > 0 || audioFiles.length > 0 || safeVideo) ? (
        <div className="grid gap-4 md:grid-cols-2">
          {solutionFiles.length > 0 || safeVideo ? (
            <div className="space-y-3 rounded-[6px] border border-[#e2e4e8] bg-white p-4">
              <h3 className="text-[14px] font-semibold text-[#1e293b]">
                Lời giải toàn bài
              </h3>
              {solutionFiles.map((f) => (
                <a
                  key={f.id}
                  href={f.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-[6px] border border-[#e2e4e8] px-3 py-2 text-[13px] text-[#2188db] hover:bg-[#f0f7fc]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="truncate font-medium">{f.fileName}</span>
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ))}
              {safeVideo ? (
                <a
                  href={safeVideo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-[6px] border border-[#e2e4e8] px-3 py-2 text-[13px] text-[#2188db] hover:bg-[#f0f7fc]"
                >
                  <span className="flex items-center gap-2">
                    <Video className="h-4 w-4 shrink-0" />
                    <span className="font-medium">Video lời giải toàn bài</span>
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : null}
            </div>
          ) : null}

          {audioFiles.length > 0 ? (
            <div className="space-y-3 rounded-[6px] border border-[#e2e4e8] bg-white p-4">
              <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#1e293b]">
                <Volume2 className="h-4 w-4 text-[#2188db]" />
                Tệp âm thanh bài nghe ({audioFiles.length})
              </h3>
              <div className="space-y-2.5">
                {audioFiles.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-[6px] border border-[#e2e4e8] p-2.5"
                  >
                    <p className="mb-1.5 truncate text-[12.5px] font-medium text-[#334155]">
                      {a.fileName}
                    </p>
                    <audio controls preload="none" src={a.signedUrl} className="w-full h-9" />
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Per-Question Explanations */}
      {questions.length === 0 ? (
        solutionFiles.length === 0 && !safeVideo ? (
          <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-10 text-center text-[13px] text-[#858585]">
            Chưa có lời giải chi tiết cho bài tập này.
          </div>
        ) : null
      ) : (
        <div className="divide-y divide-[#e2e4e8] rounded-[6px] border border-[#e2e4e8] bg-white">
          {questions.map((q) => (
            <div key={q.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-[#1e293b]">
                    Câu {q.displayOrder}
                  </span>
                  <span className="rounded bg-[#dcfce7] px-2 py-0.5 text-[12px] font-semibold text-[#169447]">
                    Đáp án: {q.correctLabelSummary || "—"}
                  </span>
                </div>
                {q.solutionVideoUrl && /^https?:\/\//i.test(q.solutionVideoUrl) ? (
                  <a
                    href={q.solutionVideoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2188db] hover:underline"
                  >
                    <Video className="h-3.5 w-3.5" />
                    Video lời giải
                  </a>
                ) : null}
              </div>

              {q.explanationJson ? (
                <div className="rounded-[6px] bg-[#fffbeb] p-3 text-[13px] text-[#334155]">
                  <RichTextRenderer doc={q.explanationJson} />
                </div>
              ) : (
                <p className="text-[12.5px] italic text-[#858585]">
                  Chưa có giải thích chi tiết cho câu này.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
