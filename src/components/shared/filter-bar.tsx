import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

interface FilterBarProps {
  children: ReactNode;
  className?: string;
}

export function FilterBar({ children, className }: FilterBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3.5",
        className
      )}
    >
      {children}
    </div>
  );
}
