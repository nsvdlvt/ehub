"use client";

import { Flag } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface NavigatorItem {
  questionId: string;
  index: number;
  answered: boolean;
  flagged: boolean;
}

interface QuestionNavigatorProps {
  items: NavigatorItem[];
  currentIndex: number;
  onSelect: (index: number) => void;
}

export function QuestionNavigator({
  items,
  currentIndex,
  onSelect,
}: QuestionNavigatorProps) {
  const answeredCount = items.filter((i) => i.answered).length;
  const flaggedCount = items.filter((i) => i.flagged).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Đã làm: <strong className="text-foreground">{answeredCount}</strong>/{items.length}
        </span>
        <span>
          Đánh dấu: <strong className="text-amber-600 dark:text-amber-400">{flaggedCount}</strong>
        </span>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {items.map((item) => {
          const isCurrent = item.index === currentIndex;
          return (
            <button
              key={item.questionId}
              type="button"
              onClick={() => onSelect(item.index)}
              className={cn(
                "relative flex h-10 items-center justify-center rounded-xl border text-xs font-semibold transition-all cursor-pointer",
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground ring-2 ring-primary/30"
                  : item.answered
                    ? "border-accent/50 bg-accent/15 text-accent"
                    : "border-border bg-card text-foreground hover:bg-secondary"
              )}
            >
              {item.index + 1}
              {item.flagged ? (
                <Flag className="absolute -right-1 -top-1 h-3 w-3 fill-amber-500 text-amber-500" />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Đang xem
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" /> Đã trả lời
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Flag className="h-3 w-3 fill-amber-500 text-amber-500" /> Xem lại
        </span>
      </div>
    </div>
  );
}
