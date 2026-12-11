"use client";

import { CheckCircle2, FileCheck2, Settings, Sparkles } from "lucide-react";

export type DraftWorkflowStepKey = "review" | "extensions" | "publish";

export function DraftWorkflowSteps({
  classCode,
  draftId,
  activeStep,
  onNavigate,
}: {
  classCode: string;
  draftId: string;
  activeStep: DraftWorkflowStepKey;
  onNavigate?: (href: string) => Promise<void> | void;
}) {
  const steps: Array<{
    key: DraftWorkflowStepKey;
    number: number;
    label: string;
    href: string;
    icon: typeof FileCheck2;
  }> = [
    {
      key: "review",
      number: 1,
      label: "Đáp án",
      href: `/teacher/classes/${classCode}/assignments/create/${draftId}/review`,
      icon: FileCheck2,
    },
    {
      key: "extensions",
      number: 2,
      label: "Mở rộng",
      href: `/teacher/classes/${classCode}/assignments/create/${draftId}/extensions`,
      icon: Sparkles,
    },
    {
      key: "publish",
      number: 3,
      label: "Thông tin bài tập",
      href: `/teacher/classes/${classCode}/assignments/create/${draftId}/publish`,
      icon: Settings,
    },
  ];

  const activeIdx = steps.findIndex((s) => s.key === activeStep);

  return (
    <nav
      aria-label="Quy trình hoàn thiện bài tập"
      className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-xs"
    >
      {steps.map((step, idx) => {
        const isCurrent = step.key === activeStep;
        const isPast = idx < activeIdx;
        const Icon = step.icon;
        return (
          <div key={step.key} className="flex items-center gap-2">
            {idx > 0 && <span className="text-muted-foreground">→</span>}
            <button
              type="button"
              onClick={() => {
                if (!isCurrent) {
                  if (onNavigate) void onNavigate(step.href);
                  else window.location.assign(step.href);
                }
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                isCurrent
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : isPast
                  ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {isPast ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Icon className="h-4 w-4" />
              )}
              <span>
                {step.number}. {step.label}
              </span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
