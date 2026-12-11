"use client";

import { memo } from "react";
import { BookOpen, ChevronDown, ChevronUp, X } from "lucide-react";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import type { ReadingGroupRecord } from "@/types/database";

const PASSAGE_TYPE_LABELS: Record<string, string> = {
  comprehension: "Đọc hiểu",
  cloze: "Điền từ đoạn văn (Cloze Test)",
  multi_text: "Đọc nhiều đoạn văn",
  advertisement: "Thông báo / Quảng cáo / Email",
  matching_headings: "Nối tiêu đề / Thông tin",
};

/**
 * Memoized sticky Reading Passage panel so navigating between questions inside the same
 * Reading Group never re-renders the passage or resets its independent scroll position.
 */
export const ReadingPassagePanel = memo(function ReadingPassagePanel({
  readingGroup,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: {
  readingGroup: ReadingGroupRecord;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const contentBody = (
    <div className="space-y-3">
      {readingGroup.instructions && (
        <p className="rounded-lg border border-indigo-200/70 bg-indigo-50/60 px-3 py-2 text-xs italic text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          {readingGroup.instructions}
        </p>
      )}
      <div className="prose prose-sm max-w-none text-sm leading-relaxed text-foreground dark:prose-invert">
        <RichTextRenderer
          doc={readingGroup.passage_content}
          fallbackText={readingGroup.passage_text}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet Split Panel */}
      <aside className="rounded-2xl border border-indigo-200 bg-card shadow-xs lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100vh-6.5rem)] lg:flex-col dark:border-indigo-900/70">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <h2 className="truncate text-sm font-bold text-foreground">
                {readingGroup.title}
              </h2>
            </div>
            <span className="mt-0.5 inline-block text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
              {PASSAGE_TYPE_LABELS[readingGroup.passage_type] ?? "Bài đọc"}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted lg:hidden"
          >
            {collapsed ? (
              <>
                Mở bài đọc <ChevronDown className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Thu gọn <ChevronUp className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>

        <div
          className={`overflow-y-auto px-4 py-4 lg:block ${
            collapsed ? "hidden" : "max-h-[55vh] lg:max-h-none"
          }`}
        >
          {contentBody}
        </div>
      </aside>

      {/* Mobile Drawer Overlay (keeps question state completely intact when opened/closed) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-background lg:hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              <span className="text-sm font-bold">{readingGroup.title}</span>
            </div>
            <button
              type="button"
              onClick={onCloseMobile}
              className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold"
            >
              <X className="h-4 w-4" />
              Đóng bài đọc
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{contentBody}</div>
        </div>
      )}
    </>
  );
});
