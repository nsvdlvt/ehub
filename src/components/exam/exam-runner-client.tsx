"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  CloudOff,
  LayoutGrid,
  Loader2,
  Maximize2,
  Radio,
  Send,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CountdownTimer } from "@/components/exam/countdown-timer";
import { QuestionNavigator } from "@/components/exam/question-navigator";
import { ExamQuestion } from "@/components/exam/exam-question";
import { ReadingPassagePanel } from "@/components/exam/reading-passage-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { SanitizedStudentQuestion, StudentAnswerPayload } from "@/types/database";
import { toast } from "sonner";

interface SavedAnswerState {
  answerData: StudentAnswerPayload;
  isFlagged: boolean;
}

function isAnswered(
  type: SanitizedStudentQuestion["question_type"],
  data: StudentAnswerPayload | undefined
): boolean {
  if (!data) return false;
  switch (type) {
    case "single_choice":
    case "true_false":
      return Boolean(data.selected_option_id);
    case "multiple_choice":
      return Boolean(data.selected_option_ids && data.selected_option_ids.length > 0);
    case "fill_in_blank":
    case "short_answer":
    case "essay":
      return Boolean(data.text_value && data.text_value.trim().length > 0);
    case "matching":
      return Boolean(
        data.matching_pairs && Object.values(data.matching_pairs).some(Boolean)
      );
    case "ordering":
      return Boolean(data.ordered_option_ids && data.ordered_option_ids.length > 0);
    case "file_upload":
      return Boolean(data.file_path);
    default:
      return false;
  }
}

export function ExamRunnerClient({
  attemptId,
  examTitle,
  expiresAt,
  serverNowIso,
  isTimed = true,
  autoSubmitOnExpire = true,
  fullscreenMonitoring = false,
  audioFiles = [],
  questions,
  initialAnswers,
}: {
  attemptId: string;
  examTitle: string;
  expiresAt: string;
  serverNowIso?: string;
  isTimed?: boolean;
  autoSubmitOnExpire?: boolean;
  fullscreenMonitoring?: boolean;
  audioFiles?: Array<{ id: string; fileName: string; signedUrl: string | null; readingGroupId?: string | null }>;
  questions: SanitizedStudentQuestion[];
  initialAnswers: Record<string, SavedAnswerState>;
}) {
  const router = useRouter();
  const storageKey = `ehub_attempt_backup_${attemptId}`;
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sendMonitoringEvent = useCallback(
    (
      eventType:
        | "TAB_HIDDEN"
        | "TAB_VISIBLE"
        | "WINDOW_BLUR"
        | "WINDOW_FOCUS"
        | "FULLSCREEN_EXIT"
        | "FULLSCREEN_ENTER"
        | "HEARTBEAT"
        | "RECONNECTED",
      durationMs?: number | null,
      metadata?: Record<string, unknown>
    ) => {
      try {
        void fetch(`/api/student/attempts/${attemptId}/monitoring`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            eventType,
            occurredAt: new Date().toISOString(),
            durationMs: durationMs && durationMs > 0 ? Math.round(durationMs) : null,
            metadata: {
              fullscreenActive:
                typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false,
              ...metadata,
            },
          }),
        });
      } catch {
        // Non-blocking telemetry
      }
    },
    [attemptId]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, SavedAnswerState>>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, SavedAnswerState>;
          return { ...initialAnswers, ...parsed };
        }
      } catch {
        // Ignore storage errors
      }
    }
    return initialAnswers;
  });

  const [saveState, setSaveState] = useState<"saved" | "saving" | "offline">("saved");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [passageCollapsed, setPassageCollapsed] = useState(false);
  const [mobilePassageOpen, setMobilePassageOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const pendingSyncRef = useRef<Set<string>>(new Set());
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittedRef = useRef(false);

  const syncQuestion = useCallback(
    async (questionId: string, state: SavedAnswerState) => {
      setSaveState("saving");
      try {
        const res = await fetch(`/api/student/attempts/${attemptId}/answer`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId,
            answerData: state.answerData,
            isFlagged: state.isFlagged,
          }),
        });

        if (res.status === 409) {
          const json = await res.json();
          if (json.expired && !submittedRef.current) {
            submittedRef.current = true;
            localStorage.removeItem(storageKey);
            toast.info("Đã hết thời gian làm bài. Đang chuyển đến trang kết quả...");
            router.push(`/student/results/${attemptId}`);
            router.refresh();
          }
          return;
        }

        if (!res.ok) {
          pendingSyncRef.current.add(questionId);
          setSaveState("offline");
          return;
        }

        pendingSyncRef.current.delete(questionId);
        if (pendingSyncRef.current.size === 0) {
          setSaveState("saved");
        }
      } catch {
        pendingSyncRef.current.add(questionId);
        setSaveState("offline");
      }
    },
    [attemptId, router, storageKey]
  );

  // Persist locally & flush pending offline answers when connection returns
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(answers));
    } catch {
      // Ignore quota errors
    }
  }, [answers, storageKey]);

  useEffect(() => {
    const handleOnline = () => {
      const toFlush = Array.from(pendingSyncRef.current);
      for (const qId of toFlush) {
        if (answers[qId]) {
          syncQuestion(qId, answers[qId]);
        }
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [answers, syncQuestion]);

  // Browser focus / visibility / fullscreen / heartbeat monitoring (deduplicated)
  const awayStartedAtRef = useRef<number | null>(null);
  const awayKindRef = useRef<"tab" | "blur" | null>(null);
  const blurDelayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (submitting) return;
    const syncFsTimeout = window.setTimeout(() => {
      if (typeof document !== "undefined") {
        setIsFullscreen(Boolean(document.fullscreenElement));
      }
    }, 0);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Cancel any pending blur timer so switching tabs logs TAB_HIDDEN cleanly once
        if (blurDelayTimerRef.current !== null) {
          window.clearTimeout(blurDelayTimerRef.current);
          blurDelayTimerRef.current = null;
        }
        if (awayStartedAtRef.current === null) {
          awayStartedAtRef.current = Date.now();
          awayKindRef.current = "tab";
          sendMonitoringEvent("TAB_HIDDEN");
        }
      } else {
        if (awayStartedAtRef.current !== null) {
          const elapsed = Date.now() - awayStartedAtRef.current;
          const kind = awayKindRef.current;
          awayStartedAtRef.current = null;
          awayKindRef.current = null;
          sendMonitoringEvent(kind === "blur" ? "WINDOW_FOCUS" : "TAB_VISIBLE", elapsed);
        }
      }
    };

    const handleWindowBlur = () => {
      if (awayStartedAtRef.current !== null) return;
      if (blurDelayTimerRef.current !== null) {
        window.clearTimeout(blurDelayTimerRef.current);
      }
      // Coalesce blur + visibilitychange firing within 220ms of each other
      blurDelayTimerRef.current = window.setTimeout(() => {
        blurDelayTimerRef.current = null;
        if (document.hidden || awayStartedAtRef.current !== null) return;
        awayStartedAtRef.current = Date.now();
        awayKindRef.current = "blur";
        sendMonitoringEvent("WINDOW_BLUR");
      }, 220);
    };

    const handleWindowFocus = () => {
      if (blurDelayTimerRef.current !== null) {
        window.clearTimeout(blurDelayTimerRef.current);
        blurDelayTimerRef.current = null;
      }
      if (awayStartedAtRef.current !== null && !document.hidden) {
        const elapsed = Date.now() - awayStartedAtRef.current;
        const kind = awayKindRef.current;
        awayStartedAtRef.current = null;
        awayKindRef.current = null;
        sendMonitoringEvent(kind === "blur" ? "WINDOW_FOCUS" : "TAB_VISIBLE", elapsed);
      }
    };

    const handleFullscreenChange = () => {
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (fullscreenMonitoring) {
        sendMonitoringEvent(fsActive ? "FULLSCREEN_ENTER" : "FULLSCREEN_EXIT");
      }
    };

    const handleOnlineMonitor = () => {
      sendMonitoringEvent("RECONNECTED");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("online", handleOnlineMonitor);
    if (fullscreenMonitoring) {
      document.addEventListener("fullscreenchange", handleFullscreenChange);
    }

    const heartbeatTimer = window.setInterval(() => {
      sendMonitoringEvent("HEARTBEAT");
    }, 60_000);

    return () => {
      window.clearTimeout(syncFsTimeout);
      if (blurDelayTimerRef.current !== null) {
        window.clearTimeout(blurDelayTimerRef.current);
      }
      window.clearInterval(heartbeatTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("online", handleOnlineMonitor);
      if (fullscreenMonitoring) {
        document.removeEventListener("fullscreenchange", handleFullscreenChange);
      }
    };
  }, [fullscreenMonitoring, sendMonitoringEvent, submitting]);

  const scheduleSave = (questionId: string, nextState: SavedAnswerState) => {
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    pendingSyncRef.current.add(questionId);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      syncQuestion(questionId, nextState);
    }, 550);
  };

  const handleSubmit = useCallback(
    async (autoSubmit = false) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);

      try {
        // Flush any dirty answers first
        const dirty = Array.from(pendingSyncRef.current);
        await Promise.all(
          dirty.map((qId) =>
            answers[qId] ? syncQuestion(qId, answers[qId]) : Promise.resolve()
          )
        );

        const res = await fetch(`/api/student/attempts/${attemptId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ autoSubmit }),
        });
        const json = await res.json();
        if (!res.ok) {
          submittedRef.current = false;
          setSubmitting(false);
          toast.error(json.error ?? "Nộp bài thất bại");
          return;
        }

        try {
          localStorage.removeItem(storageKey);
        } catch {
          // Ignore
        }

        toast.success(
          autoSubmit
            ? "Đã hết giờ — bài thi của bạn đã được tự động nộp."
            : "Nộp bài thi thành công!"
        );
        router.push(`/student/results/${attemptId}`);
        router.refresh();
      } catch {
        submittedRef.current = false;
        setSubmitting(false);
        toast.error("Lỗi mạng khi nộp bài. Vui lòng thử lại.");
      }
    },
    [answers, attemptId, router, storageKey, syncQuestion]
  );

  const navigatorItems = useMemo(
    () =>
      questions.map((q, idx) => ({
        questionId: q.id,
        index: idx,
        answered: isAnswered(q.question_type, answers[q.id]?.answerData),
        flagged: Boolean(answers[q.id]?.isFlagged),
      })),
    [answers, questions]
  );

  const currentQuestion = questions[currentIndex];
  const currentReadingGroup = currentQuestion?.reading_group ?? null;
  const currentReadingGroupId = currentQuestion?.reading_group_id ?? null;
  const activeAudio = audioFiles.filter((audio) => !audio.readingGroupId || audio.readingGroupId === currentReadingGroupId);
  const siblingGroupQuestions = useMemo(() => {
    if (!currentReadingGroupId) return [];
    return questions
      .map((q, idx) => ({
        id: q.id,
        index: idx,
        groupId: q.reading_group_id,
      }))
      .filter((item) => item.groupId === currentReadingGroupId);
  }, [currentReadingGroupId, questions]);
  const currentState: SavedAnswerState = answers[currentQuestion?.id] ?? {
    answerData: {},
    isFlagged: false,
  };

  const unansweredCount = navigatorItems.filter((i) => !i.answered).length;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Sticky Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 flex-wrap py-2 max-w-full items-center justify-between gap-3 px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold sm:text-base">{examTitle}</h1>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{navigatorItems.length - unansweredCount}/{navigatorItems.length}</span>
              {saveState === "saving" ? (
                <span className="inline-flex items-center gap-1 text-primary">
                  <Loader2 className="h-3 w-3 animate-spin" /> Đang lưu...
                </span>
              ) : saveState === "offline" ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <CloudOff className="h-3 w-3" /> Đã lưu cục bộ (đang thử đồng bộ lại)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-accent">
                  <CloudCheck className="h-3 w-3" /> Đã lưu tiến độ
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {currentReadingGroup ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="lg:hidden gap-1.5 border-indigo-300 text-indigo-700 dark:border-indigo-800 dark:text-indigo-300"
                onClick={() => setMobilePassageOpen(true)}
              >
                <BookOpen className="h-4 w-4" />
                <span>Xem bài đọc</span>
              </Button>
            ) : null}
            {isTimed ? (
              <CountdownTimer
                expiresAt={expiresAt}
                serverNowIso={serverNowIso}
                onExpire={() => {
                  if (autoSubmitOnExpire) {
                    void handleSubmit(true);
                  } else {
                    router.refresh();
                  }
                }}
              />
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Mở bảng điều hướng câu hỏi"
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmSubmitOpen(true)}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Nộp bài</span>
            </Button>
          </div>
        </div>

        {/* Collapsible Mobile Question Navigator */}
        {mobileNavOpen ? (
          <div className="border-t border-border bg-card p-4 lg:hidden">
            <QuestionNavigator
              items={navigatorItems}
              currentIndex={currentIndex}
              onSelect={(idx) => {
                setCurrentIndex(idx);
                setMobileNavOpen(false);
              }}
            />
          </div>
        ) : null}

        {/* Monitoring notice + optional fullscreen prompt + Full-Exam Audio Bar */}
        <div className="border-t border-border bg-muted/30 px-4 py-1.5 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <Radio className="h-3.5 w-3.5 text-emerald-500" />
              <span>
                Phòng thi đang ghi nhận tín hiệu kết nối và trạng thái cửa sổ để hỗ trợ giám sát.
              </span>
            </div>
            {fullscreenMonitoring && !isFullscreen ? (
              <button
                type="button"
                onClick={() => {
                  void document.documentElement.requestFullscreen?.().catch(() => {});
                }}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <Maximize2 className="h-3 w-3" />
                Bật chế độ toàn màn hình
              </button>
            ) : fullscreenMonitoring && isFullscreen ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                <Maximize2 className="h-3 w-3" />
                Đang ở chế độ toàn màn hình
              </span>
            ) : null}
          </div>
        </div>

        {activeAudio.length > 0 && (
          <div className="border-t border-border bg-indigo-50/40 px-4 py-2 sm:px-6 dark:bg-indigo-950/20">
            <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800 dark:text-indigo-200">
                <Volume2 className="h-4 w-4" />
                Audio nghe toàn bài:
              </span>
              <div className="flex flex-1 flex-wrap gap-3">
                {activeAudio.map((audio) =>
                  audio.signedUrl ? (
                    <div
                      key={audio.id}
                      className="flex items-center gap-2 rounded-lg border border-indigo-200/80 bg-card px-2.5 py-1 dark:border-indigo-900"
                    >
                      <span className="max-w-[160px] truncate text-xs font-medium">
                        {audio.fileName}
                      </span>
                      <audio controls preload="metadata" src={audio.signedUrl} className="h-8 max-w-[240px]" />
                    </div>
                  ) : null
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main
        className="grid w-full flex-1 gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_270px]"
      >
        <div
          className={
            currentReadingGroup
              ? "grid items-start gap-6 lg:grid-cols-12"
              : "space-y-4"
          }
        >
          {currentReadingGroup ? (
            <div className="lg:col-span-5">
              <ReadingPassagePanel
                key={currentReadingGroup.id}
                readingGroup={currentReadingGroup}
                collapsed={passageCollapsed}
                onToggleCollapse={() => setPassageCollapsed((v) => !v)}
                mobileOpen={mobilePassageOpen}
                onCloseMobile={() => setMobilePassageOpen(false)}
              />
            </div>
          ) : null}

          <div
            className={
              currentReadingGroup ? "space-y-4 lg:col-span-7" : "space-y-4"
            }
          >
            {currentReadingGroup && siblingGroupQuestions.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-200/70 bg-indigo-50/40 px-3 py-2 text-xs dark:border-indigo-900 dark:bg-indigo-950/20">
                <span className="mr-1 font-semibold text-indigo-800 dark:text-indigo-300">
                  Câu hỏi trong bài đọc:
                </span>
                {siblingGroupQuestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentIndex(item.index)}
                    className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                      item.index === currentIndex
                        ? "bg-indigo-600 text-white"
                        : "bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    Câu {item.index + 1}
                  </button>
                ))}
              </div>
            ) : null}

            {currentQuestion ? (
              <ExamQuestion
                attemptId={attemptId}
                question={currentQuestion}
                questionNumber={currentIndex + 1}
                answer={currentState.answerData}
                isFlagged={currentState.isFlagged}
                disabled={submitting}
                onAnswerChange={(nextData) =>
                  scheduleSave(currentQuestion.id, {
                    ...currentState,
                    answerData: nextData,
                  })
                }
                onToggleFlag={() =>
                  scheduleSave(currentQuestion.id, {
                    ...currentState,
                    isFlagged: !currentState.isFlagged,
                  })
                }
              />
            ) : null}

            <div className="flex items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={currentIndex === 0 || submitting}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Câu trước
              </Button>

              {currentIndex < questions.length - 1 ? (
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                  }
                >
                  Câu tiếp
                  <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="accent"
                  disabled={submitting}
                  onClick={() => setConfirmSubmitOpen(true)}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Hoàn thành &amp; Nộp bài
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Navigator Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border border-border bg-card p-5 space-y-4">
            <h2 className="text-sm font-semibold">Danh sách câu hỏi</h2>
            <QuestionNavigator
              items={navigatorItems}
              currentIndex={currentIndex}
              onSelect={setCurrentIndex}
            />
          </div>
        </aside>
      </main>

      <ConfirmDialog
        open={confirmSubmitOpen}
        onOpenChange={setConfirmSubmitOpen}
        title="Xác nhận nộp bài thi?"
        description={
          unansweredCount > 0
            ? `Bạn vẫn còn ${unansweredCount} câu hỏi chưa trả lời. Sau khi nộp, bạn không thể chỉnh sửa bài làm.`
            : "Tất cả câu hỏi đã được trả lời. Xác nhận hoàn thành và nộp bài thi của bạn."
        }
        confirmLabel="Nộp bài"
        loading={submitting}
        onConfirm={() => handleSubmit(false)}
      />
    </div>
  );
}
