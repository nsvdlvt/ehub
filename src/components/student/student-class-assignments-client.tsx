"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileCheck,
  FileText,
  Folder,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { StartExamButton } from "@/components/student/start-exam-button";
import { CountdownTimer } from "@/components/exam/countdown-timer";
import { cn } from "@/lib/utils/cn";
import type { SidebarVisibility } from "@/lib/navigation/mode";

export interface StudentAssignmentItem {
  id: string;
  title: string;
  instructions: string | null;
  folderName: string | null;
  assignmentKind: string;
  assignmentMode: string;
  startsAt: string | null;
  dueAt: string | null;
  durationMinutes: number;
  isTimed: boolean;
  maxAttempts: number;
  attemptsUsed: number;
  scoringMethod: string;
  passwordEnabled: boolean;
  studentResultPermission: string;
  preventAnswerReview: boolean;
  createdAt: string;
  questionCount: number;
  maxScoreLabel: string;
  officialScoreLabel: string | null;
  progressPercent: number;
  scoreVisible: boolean;
  hasPendingManualGrading: boolean;
  inProgressAttemptId: string | null;
  inProgressExpiresAt: string | null;
  autoSubmitOnExpire: boolean;
  latestSubmittedAttemptId: string | null;
  stateKey:
    | "not_started"
    | "in_progress"
    | "submitted_can_retry"
    | "submitted_exhausted"
    | "not_opened"
    | "expired_unsubmitted"
    | "expired_submitted";
}

type SortKey = "newest" | "oldest" | "unsubmitted_first" | "highest_score";

const MODE_LABELS: Record<string, string> = {
  interactive_import: "Trắc nghiệm tách câu",
  interactive: "Trắc nghiệm tương tác",
  interactive_manual: "Tạo câu hỏi thủ công",
  original_document: "Bài tập file gốc",
  mixed: "Trắc nghiệm & Tự luận",
};

const SCORING_LABELS: Record<string, string> = {
  highest: "Lần cao nhất",
  latest: "Lần mới nhất",
  first: "Lần đầu tiên",
  average: "Trung bình các lần",
};

const PERMISSION_LABELS: Record<string, string> = {
  none: "Không xem kết quả",
  score_only: "Chỉ xem điểm",
  score_and_answers: "Xem điểm & đáp án",
  score_answers_and_explanations: "Xem điểm, đáp án & giải thích",
};

function formatVietnameseShortDate(iso: string | null): string {
  if (!iso) return "Không giới hạn";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${day} tháng ${month}`;
}

function formatVietnameseDateTime(iso: string | null): string {
  if (!iso) return "Không đặt";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ModeIcon({ mode }: { mode: string }) {
  if (mode === "original_document") {
    return <FileText className="h-4 w-4 text-[#2188db]" />;
  }
  if (mode === "interactive_manual") {
    return <PenTool className="h-4 w-4 text-[#2188db]" />;
  }
  return <FileCheck className="h-4 w-4 text-[#2188db]" />;
}

function statusHeaderMeta(item: StudentAssignmentItem): {
  label: string;
  bgClass: string;
} {
  switch (item.stateKey) {
    case "in_progress":
      return { label: "Đang làm", bgClass: "bg-[#2188db]" };
    case "not_opened":
      return { label: "Chưa mở", bgClass: "bg-[#353840]" };
    case "expired_unsubmitted":
      return { label: "Đã hết hạn", bgClass: "bg-[#353840]" };
    case "submitted_can_retry":
    case "submitted_exhausted":
    case "expired_submitted":
      if (item.scoreVisible && item.officialScoreLabel !== null) {
        return {
          label: `${item.officialScoreLabel}/${item.maxScoreLabel} điểm`,
          bgClass: "bg-[#169447]",
        };
      }
      return { label: "Đã nộp bài", bgClass: "bg-[#169447]" };
    case "not_started":
    default:
      return { label: "Chưa làm", bgClass: "bg-[#353840]" };
  }
}

export function StudentClassAssignmentsClient({
  className,
  assignments,
  folders,
  serverNowIso,
  initialSelectedId,
}: {
  classCode: string;
  className: string;
  assignments: StudentAssignmentItem[];
  folders: string[];
  serverNowIso?: string;
  initialSelectedId: string | null;
}) {
  const router = useRouter();
  const autoSubmittedRef = useRef<Set<string>>(new Set());
  const [folderVisibility, setFolderVisibility] =
    useState<SidebarVisibility>("expanded");
  const [activeFolder, setActiveFolder] = useState<string>("__all__");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  const [mobileFolderOpen, setMobileFolderOpen] = useState(false);
  const [mobileInfoOpen, setMobileInfoOpen] = useState(false);

  // Keep running countdown watcher for any active timed attempts so expiry auto-submits even from the list view
  useEffect(() => {
    const activeTimed = assignments.filter(
      (a) =>
        a.stateKey === "in_progress" &&
        a.isTimed &&
        a.autoSubmitOnExpire &&
        Boolean(a.inProgressAttemptId) &&
        Boolean(a.inProgressExpiresAt)
    );
    if (activeTimed.length === 0) return;

    const serverOffset = serverNowIso
      ? new Date(serverNowIso).getTime() - Date.now()
      : 0;

    const checkExpired = async () => {
      const serverNow = Date.now() + serverOffset;
      const toSubmit = activeTimed.filter((a) => {
        const aid = a.inProgressAttemptId!;
        if (autoSubmittedRef.current.has(aid)) return false;
        return new Date(a.inProgressExpiresAt!).getTime() <= serverNow;
      });
      if (toSubmit.length === 0) return;

      for (const item of toSubmit) {
        autoSubmittedRef.current.add(item.inProgressAttemptId!);
      }
      await Promise.all(
        toSubmit.map((item) =>
          fetch(`/api/student/attempts/${item.inProgressAttemptId}/submit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ autoSubmit: true }),
          }).catch(() => null)
        )
      );
      router.refresh();
    };

    void checkExpired();
    const timer = window.setInterval(() => {
      void checkExpired();
    }, 1000);
    const onVisibility = () => {
      if (!document.hidden) void checkExpired();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [assignments, router, serverNowIso]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = assignments.filter((a) => {
      if (activeFolder !== "__all__") {
        if ((a.folderName ?? "").toLowerCase() !== activeFolder.toLowerCase()) {
          return false;
        }
      }
      if (q) {
        return (
          a.title.toLowerCase().includes(q) ||
          (MODE_LABELS[a.assignmentMode] ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "oldest") {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === "unsubmitted_first") {
        const scoreA = a.stateKey === "not_started" || a.stateKey === "in_progress" ? 0 : 1;
        const scoreB = b.stateKey === "not_started" || b.stateKey === "in_progress" ? 0 : 1;
        if (scoreA !== scoreB) return scoreA - scoreB;
      }
      if (sortBy === "highest_score") {
        return b.progressPercent - a.progressPercent;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return list;
  }, [assignments, activeFolder, search, sortBy]);

  const selected = useMemo(
    () =>
      assignments.find((a) => a.id === selectedId) ?? filtered[0] ?? null,
    [assignments, filtered, selectedId]
  );

  const renderFolderTree = (closeOnPick = false) => (
    <div className="flex h-full flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-[#e2e4e8] px-3.5 py-2.5">
        <span className="text-[13px] font-semibold text-[#1e293b]">Thư mục</span>
        {!closeOnPick ? (
          <button
            type="button"
            onClick={() => setFolderVisibility("hidden")}
            title="Ẩn thư mục"
            className="hidden rounded-[5px] p-1 text-[#858585] hover:bg-[#f1f5f9] lg:inline-flex"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="flex-1 space-y-0.5 overflow-y-auto ehub-scroll p-2">
        <button
          type="button"
          onClick={() => {
            setActiveFolder("__all__");
            if (closeOnPick) setMobileFolderOpen(false);
          }}
          className={cn(
            "flex w-full items-center justify-between rounded-[6px] px-2.5 py-2 text-left text-[13px] transition-colors",
            activeFolder === "__all__"
              ? "bg-[#f0f7fc] font-medium text-[#2188db]"
              : "text-[#334155] hover:bg-[#f8fafc]"
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span className="truncate">Tất cả bài tập</span>
          </span>
          <span className="text-[11.5px] text-[#858585]">{assignments.length}</span>
        </button>

        {folders.map((folderName) => {
          const active =
            activeFolder.toLowerCase() === folderName.toLowerCase();
          const count = assignments.filter(
            (a) => (a.folderName ?? "").toLowerCase() === folderName.toLowerCase()
          ).length;

          return (
            <button
              key={folderName}
              type="button"
              onClick={() => {
                setActiveFolder(folderName);
                if (closeOnPick) setMobileFolderOpen(false);
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-[6px] px-2.5 py-2 text-left text-[13px] transition-colors",
                active
                  ? "bg-[#f0f7fc] font-medium text-[#2188db]"
                  : "text-[#334155] hover:bg-[#f8fafc]"
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Folder className="h-4 w-4 shrink-0" />
                <span className="truncate">{folderName}</span>
              </span>
              <span className="text-[11.5px] text-[#858585]">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderInfoPanel = (item: StudentAssignmentItem) => {
    const header = statusHeaderMeta(item);
    const remaining = Math.max(0, item.maxAttempts - item.attemptsUsed);
    const canViewResultLink =
      Boolean(item.latestSubmittedAttemptId) &&
      (item.scoreVisible || !item.preventAnswerReview || item.stateKey !== "expired_unsubmitted");

    return (
      <div className="flex h-full flex-col bg-white">
        {/* Centered Status Header (50-54px) */}
        <div
          className={cn(
            "flex h-[52px] shrink-0 items-center justify-center px-4 text-center text-[14px] font-semibold text-white",
            header.bgClass
          )}
        >
          {header.label}
        </div>

        <div className="flex-1 overflow-y-auto ehub-scroll p-4">
          <h3 className="text-[15px] font-semibold leading-snug text-[#1e293b]">
            {item.title}
          </h3>

          {/* Compact Key-Value Metadata */}
          <dl className="mt-3.5 space-y-2 text-[12.5px]">
            {item.stateKey === "in_progress" &&
            item.isTimed &&
            item.inProgressExpiresAt ? (
              <div className="flex items-center justify-between gap-2 rounded-[6px] bg-[#fff7ed] px-2.5 py-1.5">
                <dt className="font-medium text-[#c2410c]">Thời gian còn lại</dt>
                <dd>
                  <CountdownTimer
                    expiresAt={item.inProgressExpiresAt}
                    serverNowIso={serverNowIso}
                    onExpire={() => {}}
                    className="rounded-[4px] px-2 py-0.5 text-[12px]"
                  />
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#858585]">Số lần làm bài</dt>
              <dd className="font-medium text-[#1e293b]">
                {item.maxAttempts >= 999 ? "Không giới hạn" : item.maxAttempts}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#858585]">Đã làm</dt>
              <dd className="font-medium text-[#1e293b]">
                {item.attemptsUsed}/
                {item.maxAttempts >= 999 ? "∞" : item.maxAttempts}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#858585]">Lấy điểm</dt>
              <dd className="font-medium text-[#1e293b]">
                {SCORING_LABELS[item.scoringMethod] ?? item.scoringMethod}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#858585]">Loại</dt>
              <dd className="text-right font-medium text-[#1e293b]">
                {MODE_LABELS[item.assignmentMode] ?? item.assignmentMode}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#858585]">Ngày tạo</dt>
              <dd className="font-medium text-[#1e293b]">
                {formatVietnameseShortDate(item.createdAt)}
              </dd>
            </div>
          </dl>

          {detailsExpanded ? (
            <dl className="mt-3 space-y-2 border-t border-[#f1f5f9] pt-3 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Thời lượng làm bài</dt>
                <dd className="font-medium text-[#1e293b]">
                  {item.isTimed ? `${item.durationMinutes} phút` : "Không giới hạn"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Thời gian bắt đầu</dt>
                <dd className="font-medium text-[#1e293b]">
                  {formatVietnameseDateTime(item.startsAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Hạn nộp</dt>
                <dd className="font-medium text-[#1e293b]">
                  {formatVietnameseDateTime(item.dueAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Số câu</dt>
                <dd className="font-medium text-[#1e293b]">{item.questionCount}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Tổng điểm</dt>
                <dd className="font-medium text-[#1e293b]">{item.maxScoreLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Số lượt còn lại</dt>
                <dd className="font-medium text-[#1e293b]">
                  {item.maxAttempts >= 999 ? "Không giới hạn" : remaining}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Yêu cầu mật khẩu</dt>
                <dd className="font-medium text-[#1e293b]">
                  {item.passwordEnabled ? "Có" : "Không"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Quyền xem kết quả</dt>
                <dd className="text-right font-medium text-[#1e293b]">
                  {PERMISSION_LABELS[item.studentResultPermission] ??
                    item.studentResultPermission}
                </dd>
              </div>
              {item.instructions ? (
                <div className="border-t border-[#f1f5f9] pt-2">
                  <dt className="mb-1 text-[#858585]">Hướng dẫn làm bài</dt>
                  <dd className="whitespace-pre-wrap text-[#334155]">
                    {item.instructions}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          <button
            type="button"
            onClick={() => setDetailsExpanded((prev) => !prev)}
            aria-label={detailsExpanded ? "Thu gọn" : "Xem thêm"}
            className="mt-2.5 flex w-full items-center justify-center rounded-[5px] py-1 text-[#858585] hover:bg-[#f8fafc] hover:text-[#2188db]"
          >
            {detailsExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {/* Student Action Matrix (Spec Section 24) */}
          <div className="mt-3 space-y-2 border-t border-[#e2e4e8] pt-3.5">
            {item.stateKey === "not_started" ? (
              <div className="[&>button]:flex [&>button]:h-10 [&>button]:w-full [&>button]:items-center [&>button]:justify-between [&>button]:rounded-[6px] [&>button]:bg-[#2188db] [&>button]:px-4 [&>button]:text-[13.5px] [&>button]:font-medium [&>button]:text-white [&>button]:hover:bg-[#2563eb]">
                <StartExamButton
                  assignmentId={item.id}
                  disabled={false}
                  label="Bắt đầu"
                />
              </div>
            ) : null}

            {item.stateKey === "in_progress" && item.inProgressAttemptId ? (
              <Link
                href={`/student/exam/${item.inProgressAttemptId}`}
                className="flex h-10 w-full items-center justify-between rounded-[6px] bg-[#2188db] px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-[#2563eb]"
              >
                <span>Tiếp tục làm bài</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}

            {(item.stateKey === "submitted_can_retry" ||
              item.stateKey === "submitted_exhausted" ||
              item.stateKey === "expired_submitted") &&
            item.latestSubmittedAttemptId ? (
              <>
                {canViewResultLink ? (
                  <Link
                    href={`/student/results/${item.latestSubmittedAttemptId}`}
                    className="flex h-10 w-full items-center justify-between rounded-[6px] bg-[#2188db] px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-[#2563eb]"
                  >
                    <span>Xem kết quả</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <Button
                    type="button"
                    disabled
                    className="flex h-10 w-full items-center justify-between rounded-[6px]"
                  >
                    <span>Đã nộp bài</span>
                  </Button>
                )}

                {item.stateKey === "submitted_can_retry" ? (
                  <div className="[&>button]:flex [&>button]:h-9 [&>button]:w-full [&>button]:items-center [&>button]:justify-between [&>button]:rounded-[6px] [&>button]:border [&>button]:border-[#e2e4e8] [&>button]:bg-white [&>button]:px-4 [&>button]:text-[13px] [&>button]:font-medium [&>button]:text-[#1e293b] [&>button]:hover:bg-[#f0f7fc]">
                    <StartExamButton
                      assignmentId={item.id}
                      disabled={false}
                      label="Làm lại"
                    />
                  </div>
                ) : null}
              </>
            ) : null}

            {item.stateKey === "not_opened" ? (
              <Button
                type="button"
                disabled
                className="flex h-10 w-full items-center justify-between rounded-[6px]"
              >
                <span>Chưa đến thời gian làm</span>
              </Button>
            ) : null}

            {item.stateKey === "expired_unsubmitted" ? (
              <Button
                type="button"
                disabled
                variant="secondary"
                className="flex h-10 w-full items-center justify-between rounded-[6px]"
              >
                <span>Đã hết hạn</span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Page Header (56px) */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#e2e4e8] px-4">
        <div className="flex items-center gap-2.5">
          {folders.length > 0 && folderVisibility === "hidden" ? (
            <button
              type="button"
              onClick={() => setFolderVisibility("expanded")}
              title="Hiện thư mục"
              className="hidden items-center gap-1.5 rounded-[6px] border border-[#e2e4e8] px-2.5 py-1 text-[12px] font-medium text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db] lg:inline-flex"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
              <span>Thư mục</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setMobileFolderOpen(true)}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#e2e4e8] px-2.5 py-1 text-[12px] font-medium text-[#334155] lg:hidden"
          >
            <Folder className="h-3.5 w-3.5" />
            <span>Thư mục</span>
          </button>

          <h1 className="text-[16px] font-semibold text-[#1e293b]">Bài tập</h1>
          <span className="hidden text-[12px] text-[#858585] sm:inline">
            • {className} ({filtered.length})
          </span>
        </div>
      </div>

      {/* Main 3-Pane Split Workspace (Folder Sidebar | Assignment List | Information Panel) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {folderVisibility === "expanded" ? (
          <aside className="hidden h-full w-[216px] shrink-0 border-r border-[#e2e4e8] lg:block">
            {renderFolderTree(false)}
          </aside>
        ) : null}

        {/* Center List */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
          {/* Toolbar: Search + Sort ONLY (no teacher create button) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e2e4e8] px-4 py-2.5">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#858585]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm kiếm..."
                className="h-8 rounded-[6px] border-[#e2e4e8] pl-8 text-[13px]"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sắp xếp bài tập"
              className="h-8 shrink-0 rounded-[6px] border border-[#e2e4e8] bg-white px-2.5 text-[12.5px] text-[#334155] focus:border-[#2188db] focus:outline-none"
            >
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
              <option value="unsubmitted_first">Chưa làm trước</option>
              <option value="highest_score">Điểm cao nhất</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto ehub-scroll divide-y divide-[#e2e4e8]">
            {filtered.length === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center px-6 text-center">
                <FileText className="h-9 w-9 text-[#cbd5e1]" />
                <p className="mt-2.5 text-[14px] font-medium text-[#1e293b]">
                  Chưa có bài tập nào
                </p>
                <p className="mt-1 text-[12.5px] text-[#858585]">
                  Hiện chưa có bài tập phù hợp trong mục này.
                </p>
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = selected?.id === item.id;

                let statusNode: React.ReactNode;
                if (item.stateKey === "not_started") {
                  statusNode = (
                    <span className="font-medium text-[#f44336]">Chưa làm</span>
                  );
                } else if (item.stateKey === "in_progress") {
                  statusNode = (
                    <span className="font-medium text-[#2188db]">Đang làm</span>
                  );
                } else if (item.stateKey === "not_opened") {
                  statusNode = (
                    <span className="text-[#858585]">Chưa mở</span>
                  );
                } else if (item.stateKey === "expired_unsubmitted") {
                  statusNode = (
                    <span className="font-medium text-[#f44336]">Hết hạn</span>
                  );
                } else if (item.scoreVisible && item.officialScoreLabel !== null) {
                  statusNode = (
                    <span className="font-semibold text-[#1e293b]">
                      {item.officialScoreLabel}/{item.maxScoreLabel} điểm
                    </span>
                  );
                } else {
                  statusNode = (
                    <span className="font-medium text-[#169447]">Đã nộp</span>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        setMobileInfoOpen(true);
                      }
                    }}
                    className={cn(
                      "flex min-h-[70px] w-full items-start gap-3 px-4 py-3 text-left transition-colors",
                      isSelected ? "bg-[#e3f1fc]" : "bg-white hover:bg-[#f8fafc]"
                    )}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[#f0f7fc]">
                      <ModeIcon mode={item.assignmentMode} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[14px] font-medium text-[#1e293b]">
                          {item.title}
                        </span>
                        {item.assignmentKind === "exam" ? (
                          <span className="shrink-0 rounded bg-[#f0f7fc] px-1.5 py-0.5 text-[10.5px] font-medium text-[#2188db]">
                            Kiểm tra
                          </span>
                        ) : null}
                      </div>

                      {/* Official score / Maximum score progress bar (0% if not submitted or score withheld) */}
                      <div className="h-[3.5px] w-full overflow-hidden rounded-full bg-[#d5d7db]">
                        <div
                          className="h-full rounded-full bg-[#2188db] transition-all"
                          style={{ width: `${item.progressPercent}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="truncate text-[#858585]">
                          {MODE_LABELS[item.assignmentMode] ?? item.assignmentMode}
                        </span>
                        <span className="shrink-0">{statusNode}</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Desktop Student Information Panel (300px) */}
        <aside className="hidden h-full w-[300px] shrink-0 border-l border-[#e2e4e8] lg:block">
          {selected ? (
            renderInfoPanel(selected)
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-[13px] text-[#858585]">
              Chọn một bài tập để xem thông tin và bắt đầu làm bài.
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Folder Drawer */}
      <Dialog open={mobileFolderOpen} onOpenChange={setMobileFolderOpen}>
        <DialogContent className="h-[80vh] max-w-sm overflow-hidden rounded-[6px] border-[#e2e4e8] bg-white p-0">
          <DialogTitle className="sr-only">Thư mục bài tập</DialogTitle>
          {renderFolderTree(true)}
        </DialogContent>
      </Dialog>

      {/* Mobile Info Sheet */}
      <Dialog open={mobileInfoOpen && Boolean(selected)} onOpenChange={setMobileInfoOpen}>
        <DialogContent className="h-[85vh] max-w-md overflow-hidden rounded-[6px] border-[#e2e4e8] bg-white p-0 lg:hidden">
          <DialogTitle className="sr-only">Thông tin bài tập</DialogTitle>
          {selected ? renderInfoPanel(selected) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
