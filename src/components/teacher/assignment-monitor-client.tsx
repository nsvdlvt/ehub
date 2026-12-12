"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileText,
  History,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  PlayCircle,
  Radio,
  ShieldAlert,
  Users,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { SearchInput } from "@/components/shared/search-input";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState } from "@/components/shared/empty-state";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface MonitorStudentRow {
  studentId: string;
  submissions?: Array<{ id: string; number: number }>;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  rawStatus: string;
  displayStatus:
    | "not_started"
    | "in_progress"
    | "disconnected"
    | "submitted"
    | "grading"
    | "graded"
    | "late_submission"
    | "overdue";
  isLateSubmission: boolean;
  startedAt: string | null;
  submittedAt: string | null;
  durationSeconds: number | null;
  attemptNumber: number;
  bestScore: number | null;
  maxScore: number;
  latestAttemptId: string | null;
  canViewSubmission: boolean;
  focusLossCount: number;
  fullscreenExitCount: number;
  lastHeartbeatAt: string | null;
  lastMonitoringEventAt: string | null;
  lastMonitoringEventType: string | null;
  teacherNote: string | null;
}

interface MonitoringEventItem {
  id: string;
  attempt_id: string;
  student_id: string;
  event_type: string;
  sequence_number: number;
  occurred_at: string;
  received_at: string;
  duration_ms: number | null;
  metadata: Record<string, unknown> | null;
}

const EVENT_LABELS: Record<string, { label: string; isAlert: boolean }> = {
  ATTEMPT_STARTED: { label: "Bắt đầu làm bài", isAlert: false },
  TAB_HIDDEN: { label: "Chuyển sang tab / ứng dụng khác", isAlert: true },
  TAB_VISIBLE: { label: "Quay lại màn hình làm bài", isAlert: false },
  WINDOW_BLUR: { label: "Cửa sổ thi mất tiêu điểm", isAlert: true },
  WINDOW_FOCUS: { label: "Cửa sổ thi lấy lại tiêu điểm", isAlert: false },
  FULLSCREEN_EXIT: { label: "Thoát chế độ toàn màn hình", isAlert: true },
  FULLSCREEN_ENTER: { label: "Vào chế độ toàn màn hình", isAlert: false },
  HEARTBEAT: { label: "Tín hiệu kết nối", isAlert: false },
  RECONNECTED: { label: "Kết nối lại", isAlert: false },
  ATTEMPT_SUBMITTED: { label: "Đã nộp bài", isAlert: false },
};

function formatDurationMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec} giây`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}p ${secs}s`;
}

function formatElapsedSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function formatTimeOnly(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AssignmentMonitorClient({
  assignmentId,
  assignmentTitle,
  dueAt,
  durationMinutes,
  fullscreenMonitoring = false,
  monitoringThrottleSeconds = 15,
  serverNowIso,
  rows,
  classId,
  classCode,
  gradebook = false,
}: {
  assignmentId: string;
  assignmentTitle: string;
  dueAt: string | null;
  durationMinutes?: number | null;
  fullscreenMonitoring?: boolean;
  monitoringThrottleSeconds?: number;
  serverNowIso?: string;
  rows: MonitorStudentRow[];
  classId?: string;
  classCode?: string;
  gradebook?: boolean;
}) {
  const classSlug = classCode ?? classId ?? "";
  const router = useRouter();
  const [rowPatches, setRowPatches] = useState<Record<string, Partial<MonitorStudentRow>>>({});
  const liveRows = useMemo(
    () =>
      rows.map((r) =>
        rowPatches[r.studentId] ? { ...r, ...rowPatches[r.studentId] } : r
      ),
    [rows, rowPatches]
  );
  const [nowMs, setNowMs] = useState<number>(() =>
    serverNowIso ? new Date(serverNowIso).getTime() : 0
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [gradebookSort, setGradebookSort] = useState("activity");

  // Reminders
  const [remindOpen, setRemindOpen] = useState(false);
  const [remindTargetIds, setRemindTargetIds] = useState<string[]>([]);
  const [remindMessage, setRemindMessage] = useState("");
  const [sending, setSending] = useState(false);

  // Teacher comment dialog
  const [noteRow, setNoteRow] = useState<MonitorStudentRow | null>(null);
  const [noteText, setNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Timeline modal
  const [timelineRow, setTimelineRow] = useState<MonitorStudentRow | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<MonitoringEventItem[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineTypeFilter, setTimelineTypeFilter] = useState("all");

  // Throttling toast alerts per student
  const lastAlertToastRef = useRef<Map<string, number>>(new Map());
  const rowsRef = useRef<MonitorStudentRow[]>(liveRows);

  useEffect(() => {
    rowsRef.current = liveRows;
  }, [liveRows]);

  // Live elapsed timer tick for active exams
  useEffect(() => {
    const syncId = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(syncId);
      window.clearInterval(id);
    };
  }, []);

  const loadTimeline = useCallback(
    async (attemptId: string) => {
      if (!classSlug) return;
      setTimelineLoading(true);
      try {
        const res = await fetch(
          `/api/teacher/classes/${classSlug}/assignments/${assignmentId}/monitor?attemptId=${encodeURIComponent(
            attemptId
          )}`
        );
        const json = await res.json();
        if (!res.ok) {
          toast.error(json.error ?? "Không thể tải lịch sử giám sát");
          setTimelineEvents([]);
          return;
        }
        setTimelineEvents(json.events ?? []);
      } catch {
        toast.error("Không thể tải lịch sử giám sát");
      } finally {
        setTimelineLoading(false);
      }
    },
    [assignmentId, classSlug]
  );

  // Supabase Realtime subscription scoped to this assignment
  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    try {
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(`monitor-assignment-${assignmentId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "assignment_student_status",
            filter: `assignment_id=eq.${assignmentId}`,
          },
          () => {
            router.refresh();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "exam_attempts",
            filter: `assignment_id=eq.${assignmentId}`,
          },
          (payload) => {
            const next = payload.new as Record<string, unknown> | undefined;
            if (next && typeof next.student_id === "string") {
              const sid = next.student_id;
              setRowPatches((prev) => ({
                ...prev,
                [sid]: {
                  ...prev[sid],
                  ...(typeof next.focus_loss_count === "number"
                    ? { focusLossCount: next.focus_loss_count }
                    : {}),
                  ...(typeof next.fullscreen_exit_count === "number"
                    ? { fullscreenExitCount: next.fullscreen_exit_count }
                    : {}),
                  ...(typeof next.last_heartbeat_at === "string"
                    ? { lastHeartbeatAt: next.last_heartbeat_at }
                    : {}),
                  ...(typeof next.last_monitoring_event_at === "string"
                    ? { lastMonitoringEventAt: next.last_monitoring_event_at }
                    : {}),
                  ...(typeof next.last_monitoring_event_type === "string"
                    ? { lastMonitoringEventType: next.last_monitoring_event_type }
                    : {}),
                },
              }));
            }
            router.refresh();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "exam_monitoring_events",
            filter: `assignment_id=eq.${assignmentId}`,
          },
          (payload) => {
            const ev = payload.new as MonitoringEventItem | undefined;
            if (!ev) return;

            const info = EVENT_LABELS[ev.event_type];
            const studentRow = rowsRef.current.find((r) => r.studentId === ev.student_id);

            if (info?.isAlert) {
              const throttleMs = Math.max(5, monitoringThrottleSeconds) * 1000;
              const now = Date.now();
              const prevToast = lastAlertToastRef.current.get(ev.student_id) ?? 0;
              if (now - prevToast >= throttleMs) {
                lastAlertToastRef.current.set(ev.student_id, now);
                const timeStr = formatTimeOnly(ev.occurred_at || ev.received_at);
                const actionPhrase =
                  ev.event_type === "FULLSCREEN_EXIT"
                    ? "vừa thoát toàn màn hình"
                    : "vừa rời khỏi màn hình làm bài";
                toast.warning(
                  `${studentRow?.fullName ?? "Học sinh"} ${actionPhrase} lúc ${timeStr}.`
                );
              }
            }

            if (ev.event_type === "ATTEMPT_SUBMITTED") {
              toast.success(`${studentRow?.fullName ?? "Học sinh"} vừa nộp bài thi.`);
              router.refresh();
            }

            // Refresh open timeline modal automatically if matching attempt
            setTimelineEvents((prev) => {
              if (!timelineRow || timelineRow.latestAttemptId !== ev.attempt_id) {
                return prev;
              }
              if (prev.some((item) => item.id === ev.id)) return prev;
              return [...prev, ev];
            });
          }
        )
        .subscribe();
    } catch {
      // Realtime unavailable in sandbox/offline tests
    }

    return () => {
      if (channel) {
        try {
          const supabase = createSupabaseBrowserClient();
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [assignmentId, monitoringThrottleSeconds, router, timelineRow]);

  const counts = useMemo(() => {
    const c = {
      total: liveRows.length,
      notStarted: 0,
      inProgress: 0,
      submitted: 0,
      graded: 0,
      alerts: 0,
    };
    for (const r of liveRows) {
      if (r.displayStatus === "not_started" || r.displayStatus === "overdue") {
        c.notStarted += 1;
      } else if (r.displayStatus === "in_progress" || r.displayStatus === "disconnected") {
        c.inProgress += 1;
      } else if (
        r.displayStatus === "submitted" ||
        r.displayStatus === "grading" ||
        r.displayStatus === "late_submission"
      ) {
        c.submitted += 1;
      } else if (r.displayStatus === "graded") {
        c.graded += 1;
      }
      if (r.focusLossCount > 0 || r.fullscreenExitCount > 0) {
        c.alerts += 1;
      }
    }
    return c;
  }, [liveRows]);

  const incompleteStudentIds = useMemo(
    () =>
      liveRows
        .filter(
          (r) =>
            r.displayStatus === "not_started" ||
            r.displayStatus === "in_progress" ||
            r.displayStatus === "disconnected" ||
            r.displayStatus === "overdue"
        )
        .map((r) => r.studentId),
    [liveRows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = liveRows.filter((r) => {
      if (statusFilter === "not_started") {
        if (r.displayStatus !== "not_started" && r.displayStatus !== "overdue") return false;
      } else if (statusFilter === "in_progress") {
        if (r.displayStatus !== "in_progress" && r.displayStatus !== "disconnected") return false;
      } else if (statusFilter === "submitted") {
        if (
          r.displayStatus !== "submitted" &&
          r.displayStatus !== "grading" &&
          r.displayStatus !== "late_submission"
        ) {
          return false;
        }
      } else if (statusFilter === "graded") {
        if (r.displayStatus !== "graded") return false;
      } else if (statusFilter === "alerts") {
        if (r.focusLossCount === 0 && r.fullscreenExitCount === 0) return false;
      }

      if (q) {
        return (
          r.fullName.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
    switch (gradebookSort) {
      case "name": return matches.sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));
      case "score": return matches.sort((a, b) =>
        (b.canViewSubmission ? b.bestScore ?? -Infinity : -Infinity) -
        (a.canViewSubmission ? a.bestScore ?? -Infinity : -Infinity)
      );
      case "duration": return matches.sort((a, b) => (b.durationSeconds ?? -1) - (a.durationSeconds ?? -1));
      default: return matches;
    }
  }, [liveRows, search, statusFilter, gradebookSort]);

  const openReminder = (ids: string[]) => {
    setRemindTargetIds(ids);
    setRemindOpen(true);
  };

  const handleSendReminder = async () => {
    if (remindTargetIds.length === 0) return;
    setSending(true);
    try {
      const res = await fetch(`/api/teacher/assignments/${assignmentId}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentIds: remindTargetIds,
          message: remindMessage.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể gửi nhắc nhở");
        return;
      }
      toast.success(`Đã gửi nhắc nhở tới ${json.sentCount} học sinh`);
      setRemindOpen(false);
      setRemindMessage("");
    } finally {
      setSending(false);
    }
  };

  const handleSaveNote = async () => {
    if (!noteRow || !classSlug) return;
    setSavingNote(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classSlug}/assignments/${assignmentId}/monitor`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: noteRow.studentId,
            attemptId: noteRow.latestAttemptId ?? undefined,
            note: noteText,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu ghi chú");
        return;
      }
      setRowPatches((prev) => ({
        ...prev,
        [noteRow.studentId]: {
          ...prev[noteRow.studentId],
          teacherNote: noteText.trim() || null,
        },
      }));
      toast.success("Đã lưu ghi chú giáo viên.");
      setNoteRow(null);
    } finally {
      setSavingNote(false);
    }
  };

  const badgeForStatus = (status: MonitorStudentRow["displayStatus"]) => {
    switch (status) {
      case "graded":
        return <Badge variant="success">Đã chấm</Badge>;
      case "grading":
        return <Badge variant="accent">Đang chấm</Badge>;
      case "submitted":
        return <Badge variant="accent">Đã nộp</Badge>;
      case "late_submission":
        return <Badge variant="warning">Nộp muộn</Badge>;
      case "in_progress":
        return (
          <Badge variant="warning" className="gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-600 animate-pulse" />
            Đang thi
          </Badge>
        );
      case "disconnected":
        return (
          <Badge variant="destructive" className="gap-1">
            <WifiOff className="h-3 w-3" />
            Mất kết nối
          </Badge>
        );
      case "overdue":
        return <Badge variant="destructive">Quá hạn</Badge>;
      case "not_started":
      default:
        return <Badge variant="secondary">Chưa thi</Badge>;
    }
  };

  const getSpentText = (row: MonitorStudentRow): string => {
    if (row.durationSeconds && row.durationSeconds > 0) {
      return formatElapsedSeconds(row.durationSeconds);
    }
    if (row.startedAt && row.submittedAt) {
      const diffSec =
        (new Date(row.submittedAt).getTime() - new Date(row.startedAt).getTime()) / 1000;
      return formatElapsedSeconds(diffSec);
    }
    if (
      (row.displayStatus === "in_progress" || row.displayStatus === "disconnected") &&
      row.startedAt &&
      nowMs > 0
    ) {
      const diffSec = (nowMs - new Date(row.startedAt).getTime()) / 1000;
      return formatElapsedSeconds(diffSec);
    }
    return "—";
  };

  const timelineEventCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of timelineEvents) {
      map.set(ev.event_type, (map.get(ev.event_type) ?? 0) + 1);
    }
    return map;
  }, [timelineEvents]);

  const filteredTimelineEvents = useMemo(() => {
    if (timelineTypeFilter === "all") return timelineEvents;
    return timelineEvents.filter((e) => e.event_type === timelineTypeFilter);
  }, [timelineEvents, timelineTypeFilter]);

  function downloadGradebook() {
    const rows = [
      ["Họ và tên", "Email", "Trạng thái", "Lượt làm", "Điểm", "Điểm tối đa", "Thời lượng (giây)", "Ngày nộp", "Mất tiêu điểm", "Thoát toàn màn hình"],
      ...filtered.map((row) => [
        row.fullName, row.email, row.displayStatus, row.attemptNumber,
        row.canViewSubmission ? row.bestScore : null,
        row.canViewSubmission ? row.maxScore : null,
        row.durationSeconds, row.submittedAt, row.focusLossCount, row.fullscreenExitCount,
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => {
      const raw = String(value ?? "");
      const safe = typeof value === "string" && /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    }).join(",")).join("\r\n");

    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `bang-diem-${assignmentId}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-6">
      {!gradebook && <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={
              classSlug
                ? `/teacher/classes/${classSlug}/assignments/${assignmentId}`
                : `/teacher/assignments`
            }
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại chi tiết bài tập
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              Giám sát phòng thi: {assignmentTitle}
            </h1>
            <Badge variant="outline" className="gap-1.5 text-emerald-700 dark:text-emerald-300">
              <Radio className="h-3 w-3 animate-pulse text-emerald-500" />
              Cập nhật trực tiếp
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {dueAt ? `Hạn nộp: ${formatDateTime(dueAt)}` : "Không giới hạn hạn nộp"}
            {durationMinutes ? ` • Thời lượng: ${durationMinutes} phút` : ""}
            {fullscreenMonitoring ? " • Đang bật giám sát toàn màn hình" : ""}
          </p>
        </div>

        <Button
          variant="outline"
          disabled={incompleteStudentIds.length === 0}
          onClick={() => openReminder(incompleteStudentIds)}
        >
          <BellRing className="mr-2 h-4 w-4" />
          Nhắc tất cả chưa nộp ({incompleteStudentIds.length})
        </Button>
      </div>

      }

      {/* Transparency banner */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          <strong>Lưu ý giám sát:</strong> Các sự kiện rời tab/mất tiêu điểm hoặc thoát toàn màn hình là tín hiệu hỗ trợ theo dõi phòng thi, không phải kết luận gian lận. Hệ thống ẩn toàn bộ bài làm của học sinh đang thi cho đến khi học sinh nộp bài.
        </span>
      </div>

      {/* Summary KPIs */}
      {!gradebook && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <DashboardCard title="Tổng học sinh" value={counts.total} icon={Users} />
        <DashboardCard title="Chưa thi" value={counts.notStarted} icon={Clock} />
        <DashboardCard title="Đang thi" value={counts.inProgress} icon={PlayCircle} />
        <DashboardCard title="Đã nộp" value={counts.submitted} icon={FileText} />
        <DashboardCard title="Đã chấm" value={counts.graded} icon={CheckCircle2} />
        <DashboardCard
          title="Cảnh báo giám sát"
          value={counts.alerts}
          icon={AlertTriangle}
        />
      </div>

      }

      {/* Filter Toolbar */}
      <FilterBar className="flex-wrap">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Tìm theo tên hoặc email học sinh..."
          className="flex-1 min-w-[240px]"
        />
        <div className="flex flex-wrap gap-1.5">
          {[
            { value: "all", label: `Tất cả (${liveRows.length})` },
            { value: "not_started", label: `Chưa làm (${counts.notStarted})` },
            { value: "in_progress", label: `Đang làm (${counts.inProgress})` },
            { value: "submitted", label: `Đã nộp (${counts.submitted})` },
            ...(!gradebook || counts.graded ? [{ value: "graded", label: `Đã chấm (${counts.graded})` }] : []),
            { value: "alerts", label: `Cảnh báo (${counts.alerts})` },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={statusFilter === tab.value}
              onClick={() => setStatusFilter(tab.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === tab.value
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:bg-muted"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {gradebook && (
          <div className="flex flex-wrap gap-2">
            <select value={gradebookSort} onChange={(event) => setGradebookSort(event.target.value)}
              aria-label="Sắp xếp bảng điểm" className="rounded-md border bg-background px-2 text-xs">
              <option value="activity">Theo hoạt động</option>
              <option value="name">Họ và tên</option>
              <option value="score">Điểm cao đến thấp</option>
              <option value="duration">Thời lượng dài đến ngắn</option>
            </select>
            <Button type="button" size="sm" variant="outline" disabled={!filtered.length} onClick={downloadGradebook}>Xuất CSV</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>In bảng điểm</Button>
            <Button type="button" size="sm" variant="outline" disabled={!incompleteStudentIds.length}
              onClick={() => openReminder(incompleteStudentIds)}>Nhắc nộp bài</Button>
          </div>
        )}
      </FilterBar>

      {/* Responsive Card Grid */}
      {gradebook ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs">
              <tr>{["#", "Họ và tên", "Trạng thái", "Lượt làm", "Điểm", "Thời lượng", "Ngày nộp", "Rời khỏi", "Bài làm"].map((label) =>
                <th scope="col" className="whitespace-nowrap px-3 py-3 font-medium" key={label}>{label}</th>
              )}</tr>
            </thead>
            <tbody className="divide-y">
              {filtered.length === 0 && <tr><td colSpan={9} className="py-14 text-center text-muted-foreground">Không có học sinh trong mục này</td></tr>}
              {filtered.map((row, index) => (
                <tr key={row.studentId} className="hover:bg-muted/30">
                  <td className="px-3 py-2">{index + 1}</td>
                  <th scope="row" className="px-3 py-2 font-medium">{row.fullName}</th>
                  <td className="px-3 py-2">{badgeForStatus(row.displayStatus)}</td>
                  <td className="px-3 py-2">{row.attemptNumber}</td>
                  <td className="px-3 py-2">{row.canViewSubmission && row.bestScore !== null ? formatScore(row.bestScore, row.maxScore) : "—"}</td>
                  <td className="px-3 py-2">{row.durationSeconds == null ? "—" : `${Math.floor(row.durationSeconds / 60)}p ${row.durationSeconds % 60}s`}</td>
                  <td className="px-3 py-2">{row.submittedAt ? formatDateTime(row.submittedAt) : "—"}</td>
                  <td className="px-3 py-2">{row.latestAttemptId ? (
                    <button type="button" className="text-primary underline underline-offset-4" aria-label={`Lịch sử giám sát của ${row.fullName}`}
                      onClick={() => {
                        setTimelineRow(row);
                        setTimelineTypeFilter("all");
                        void loadTimeline(row.latestAttemptId!);
                      }}>{row.focusLossCount + row.fullscreenExitCount}</button>
                  ) : "—"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {row.submissions?.map((attempt) => (
                        <Link key={attempt.id} className="whitespace-nowrap text-primary underline underline-offset-4"
                          href={`/teacher/grading/${attempt.id}`}>Lượt {attempt.number}</Link>
                      ))}
                      <button type="button" aria-label={`Ghi chú cho ${row.fullName}`} className="rounded p-1 hover:bg-muted"
                        onClick={() => {
                          setNoteRow(row);
                          setNoteText(row.teacherNote ?? "");
                        }}>
                        <MessageSquarePlus className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          title="Không có học sinh phù hợp"
          description="Thử thay đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((row) => {
            const hasAlert = row.focusLossCount > 0 || row.fullscreenExitCount > 0;
            const lastEventMeta = row.lastMonitoringEventType
              ? EVENT_LABELS[row.lastMonitoringEventType]
              : null;

            return (
              <Card
                key={row.studentId}
                className={`flex flex-col justify-between transition-colors ${
                  row.displayStatus === "in_progress"
                    ? "border-amber-300/80 dark:border-amber-800/70"
                    : row.displayStatus === "disconnected" || hasAlert
                    ? "border-orange-300/80 dark:border-orange-800/70"
                    : ""
                }`}
              >
                <CardContent className="p-4 space-y-3.5">
                  {/* Top Row: Avatar + Name + Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {row.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={row.avatarUrl}
                          alt={row.fullName}
                          className="h-10 w-10 rounded-full object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                          {getInitials(row.fullName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">{row.fullName}</p>
                        <p className="truncate text-xs text-muted-foreground">{row.email}</p>
                      </div>
                    </div>
                    <div className="shrink-0">{badgeForStatus(row.displayStatus)}</div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
                    <div>
                      <span className="text-muted-foreground">Thời gian làm:</span>
                      <p className="mt-0.5 font-mono font-semibold text-foreground">
                        {getSpentText(row)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {row.canViewSubmission ? "Điểm & Lượt:" : "Nộp bài lúc:"}
                      </span>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {row.canViewSubmission ? (
                          row.bestScore !== null ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {formatScore(row.bestScore, row.maxScore)} (Lượt {row.attemptNumber})
                            </span>
                          ) : (
                            <span>Đã nộp (Lượt {row.attemptNumber})</span>
                          )
                        ) : (
                          "—"
                        )}
                      </p>
                    </div>
                    {row.submittedAt && (
                      <div className="col-span-2 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                        Nộp lúc: <span className="font-medium text-foreground">{formatDateTime(row.submittedAt)}</span>
                      </div>
                    )}
                  </div>

                  {/* Monitoring Counters */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                        row.focusLossCount > 0
                          ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-900"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      Rời tab / mất focus: {row.focusLossCount}
                    </span>
                    {fullscreenMonitoring && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                          row.fullscreenExitCount > 0
                            ? "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-900"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        <Maximize2 className="h-3 w-3" />
                        Thoát toàn màn hình: {row.fullscreenExitCount}
                      </span>
                    )}
                  </div>

                  {/* Most recent event */}
                  {row.lastMonitoringEventType && (
                    <div className="rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      Sự kiện gần nhất:{" "}
                      <span className="font-medium text-foreground">
                        {lastEventMeta?.label ?? row.lastMonitoringEventType}
                      </span>
                      {row.lastMonitoringEventAt && (
                        <span> • {formatTimeOnly(row.lastMonitoringEventAt)}</span>
                      )}
                    </div>
                  )}

                  {/* Teacher note */}
                  {row.teacherNote && (
                    <div className="rounded-lg bg-blue-50/70 px-2.5 py-1.5 text-xs text-blue-950 dark:bg-blue-950/30 dark:text-blue-200">
                      <span className="font-semibold">Ghi chú: </span>
                      {row.teacherNote}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.canViewSubmission && row.latestAttemptId ? (
                        <Button asChild size="sm" variant="default" className="h-8 text-xs">
                          <Link href={`/teacher/grading/${row.latestAttemptId}`}>
                            <Eye className="mr-1.5 h-3.5 w-3.5" />
                            Xem bài làm
                          </Link>
                        </Button>
                      ) : row.displayStatus === "in_progress" ||
                        row.displayStatus === "disconnected" ? (
                        <span
                          title="Không thể mở bài làm khi học sinh đang thi"
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-muted/50 px-2.5 text-[11px] font-medium text-muted-foreground"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                          Đang thi — ẩn bài làm
                        </span>
                      ) : null}

                      {row.latestAttemptId && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => {
                            setTimelineRow(row);
                            setTimelineTypeFilter("all");
                            void loadTimeline(row.latestAttemptId!);
                          }}
                        >
                          <History className="mr-1.5 h-3.5 w-3.5" />
                          Lịch sử giám sát
                        </Button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs"
                        title="Thêm ghi chú giáo viên"
                        onClick={() => {
                          setNoteRow(row);
                          setNoteText(row.teacherNote ?? "");
                        }}
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                      </Button>

                      {(row.displayStatus === "not_started" ||
                        row.displayStatus === "overdue") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs"
                          title="Gửi nhắc nhở"
                          onClick={() => openReminder([row.studentId])}
                        >
                          <BellRing className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Reminder Dialog */}
      <Dialog open={remindOpen} onOpenChange={setRemindOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gửi nhắc nhở làm bài</DialogTitle>
            <DialogDescription>
              Thông báo sẽ được gửi đến {remindTargetIds.length} học sinh chưa hoàn thành.
            </DialogDescription>
          </DialogHeader>
          <textarea
            value={remindMessage}
            onChange={(e) => setRemindMessage(e.target.value)}
            rows={3}
            placeholder="Nhập lời nhắn nhắc nhở (tùy chọn)..."
            className="w-full rounded-lg border border-border bg-background p-3 text-sm"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemindOpen(false)}>
              Hủy
            </Button>
            <Button onClick={handleSendReminder} disabled={sending}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Gửi nhắc nhở
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Teacher Note Dialog */}
      <Dialog open={Boolean(noteRow)} onOpenChange={(open) => !open && setNoteRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ghi chú giáo viên — {noteRow?.fullName}</DialogTitle>
            <DialogDescription>
              Lưu nhận xét hoặc ghi chú theo dõi phòng thi cho học sinh này.
            </DialogDescription>
          </DialogHeader>
          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            rows={4}
            placeholder="Ví dụ: Em xin phép ra ngoài kiểm tra micro lúc 09:15..."
            className="w-full rounded-lg border border-border bg-background p-3 text-sm"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteRow(null)}>
              Hủy
            </Button>
            <Button onClick={handleSaveNote} disabled={savingNote}>
              {savingNote && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Lưu ghi chú
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Monitoring History Timeline Dialog */}
      <Dialog
        open={Boolean(timelineRow)}
        onOpenChange={(open) => {
          if (!open) {
            setTimelineRow(null);
            setTimelineEvents([]);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Lịch sử giám sát — {timelineRow?.fullName}</DialogTitle>
            <DialogDescription>
              Nhật ký các sự kiện phòng thi theo trình tự thời gian (không thể chỉnh sửa hoặc xóa từ phía học sinh).
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              <Badge variant="outline">Tổng sự kiện: {timelineEvents.length}</Badge>
              <Badge variant="warning">
                TAB_HIDDEN: {timelineEventCounts.get("TAB_HIDDEN") ?? 0}
              </Badge>
              <Badge variant="warning">
                WINDOW_BLUR: {timelineEventCounts.get("WINDOW_BLUR") ?? 0}
              </Badge>
              {fullscreenMonitoring && (
                <Badge variant="destructive">
                  FULLSCREEN_EXIT: {timelineEventCounts.get("FULLSCREEN_EXIT") ?? 0}
                </Badge>
              )}
            </div>

            <select
              value={timelineTypeFilter}
              onChange={(e) => setTimelineTypeFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs"
            >
              <option value="all">Tất cả loại sự kiện</option>
              {Object.keys(EVENT_LABELS).map((k) => (
                <option key={k} value={k}>
                  {k} ({timelineEventCounts.get(k) ?? 0})
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 space-y-2 py-2">
            {timelineLoading ? (
              <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Đang tải nhật ký...
              </div>
            ) : filteredTimelineEvents.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Chưa có sự kiện nào được ghi nhận.
              </p>
            ) : (
              filteredTimelineEvents.map((ev) => {
                const meta = EVENT_LABELS[ev.event_type] ?? {
                  label: ev.event_type,
                  isAlert: false,
                };
                return (
                  <div
                    key={ev.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs ${
                      meta.isAlert
                        ? "border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20"
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          #{ev.sequence_number}
                        </span>
                        <span className="font-semibold text-foreground">{meta.label}</span>
                        <code className="rounded bg-muted px-1.5 py-0.5 text-[10px]">
                          {ev.event_type}
                        </code>
                      </div>
                      {ev.duration_ms ? (
                        <p className="text-[11px] text-muted-foreground">
                          Thời lượng vắng mặt: <strong className="text-foreground">{formatDurationMs(ev.duration_ms)}</strong>
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right shrink-0 text-[11px] text-muted-foreground">
                      <p className="font-medium text-foreground">
                        {formatTimeOnly(ev.occurred_at)}
                      </p>
                      <p className="text-[10px]">Nhận: {formatTimeOnly(ev.received_at)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTimelineRow(null)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
