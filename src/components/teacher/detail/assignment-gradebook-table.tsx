"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellRing,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Loader2,
  Printer,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatDateTime, getInitials } from "@/lib/utils/cn";

export interface GradebookRow {
  studentId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  groupIds: string[];
  status: "not_started" | "in_progress" | "submitted" | "graded";
  attemptsUsed: number;
  maxAttempts: number;
  officialScoreDisplay: string | null;
  maxScoreDisplay: string;
  durationSeconds: number | null;
  submittedAt: string | null;
  leaveCount: number;
  latestAttemptId: string | null;
  canViewSubmission: boolean;
}

export interface StudyGroupFilterOption {
  id: string;
  name: string;
}

interface MonitoringEventItem {
  id: string;
  eventType: string;
  occurredAt: string;
  durationMs: number | null;
}

const EVENT_LABELS: Record<string, string> = {
  TAB_BLUR: "Chuyển cửa sổ / Mất focus",
  TAB_FOCUS: "Quay lại màn hình thi",
  VISIBILITY_HIDDEN: "Ẩn tab làm bài",
  VISIBILITY_VISIBLE: "Mở lại tab làm bài",
  FULLSCREEN_EXIT: "Thoát chế độ toàn màn hình",
  FULLSCREEN_ENTER: "Vào chế độ toàn màn hình",
  ATTEMPT_STARTED: "Bắt đầu làm bài",
  ATTEMPT_SUBMITTED: "Đã nộp bài",
};

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds < 0) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return `${m} phút ${s}s`;
}

export function AssignmentGradebookTable({
  assignmentId,
  classCode,
  rows: initialRows,
  studyGroups,
  isObjective,
}: {
  assignmentId: string;
  classCode: string;
  rows: GradebookRow[];
  studyGroups: StudyGroupFilterOption[];
  isObjective: boolean;
}) {
  const router = useRouter();
  const rows = initialRows;
  const [statusFilter, setStatusFilter] = useState<
    "all" | "not_started" | "in_progress" | "submitted"
  >("all");
  const [audienceFilter, setAudienceFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Monitoring timeline drawer
  const [timelineStudent, setTimelineStudent] = useState<GradebookRow | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<MonitoringEventItem[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  // Reminder modal
  const [remindOpen, setRemindOpen] = useState(false);
  const [remindMessage, setRemindMessage] = useState("");
  const [sendingReminder, setSendingReminder] = useState(false);

  // Subscribe to realtime submission & monitoring updates
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`gradebook-${assignmentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "exam_attempts",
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
          table: "assignment_student_status",
          filter: `assignment_id=eq.${assignmentId}`,
        },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [assignmentId, router]);

  const counts = useMemo(() => {
    const res = { all: rows.length, not_started: 0, in_progress: 0, submitted: 0 };
    for (const r of rows) {
      if (r.status === "not_started") res.not_started += 1;
      else if (r.status === "in_progress") res.in_progress += 1;
      else res.submitted += 1;
    }
    return res;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "not_started" && r.status !== "not_started") return false;
      if (statusFilter === "in_progress" && r.status !== "in_progress") return false;
      if (statusFilter === "submitted" && r.status !== "submitted" && r.status !== "graded") {
        return false;
      }
      if (audienceFilter !== "all" && !r.groupIds.includes(audienceFilter)) {
        return false;
      }
      if (q) {
        return (
          r.fullName.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, statusFilter, audienceFilter, search]);

  const toggleAllVisible = () => {
    const visibleIds = filtered.map((r) => r.studentId);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : visibleIds);
  };

  const openTimeline = async (row: GradebookRow) => {
    if (!row.latestAttemptId) return;
    setTimelineStudent(row);
    setLoadingTimeline(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/assignments/${assignmentId}/monitor?attemptId=${encodeURIComponent(
          row.latestAttemptId
        )}`
      );
      const json = await res.json();
      setTimelineEvents(Array.isArray(json.events) ? json.events : []);
    } catch {
      toast.error("Không thể tải lịch sử giám sát");
      setTimelineEvents([]);
    } finally {
      setLoadingTimeline(false);
    }
  };

  const handleSendReminder = async () => {
    const targets = selectedIds.filter((id) =>
      rows.some((r) => r.studentId === id && r.status === "not_started")
    );
    const finalTargets = targets.length > 0 ? targets : selectedIds;
    if (finalTargets.length === 0) return;

    setSendingReminder(true);
    try {
      const res = await fetch(`/api/teacher/assignments/${assignmentId}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentIds: finalTargets,
          message: remindMessage.trim() || undefined,
        }),
      });
      if (!res.ok) {
        toast.error("Không thể gửi nhắc nhở");
        return;
      }
      toast.success(`Đã gửi nhắc nhở tới ${finalTargets.length} học sinh`);
      setRemindOpen(false);
      setRemindMessage("");
      setSelectedIds([]);
    } finally {
      setSendingReminder(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Status Tabs & Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-[6px] border border-[#e2e4e8] bg-[#f8fafc] p-1">
          {(
            [
              ["all", `Tất cả (${counts.all})`],
              ["not_started", `Chưa làm (${counts.not_started})`],
              ["in_progress", `Đang làm (${counts.in_progress})`],
              ["submitted", `Đã nộp (${counts.submitted})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={cn(
                "rounded-[5px] px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                statusFilter === key
                  ? "bg-[#2188db] text-white"
                  : "text-[#475569] hover:bg-white hover:text-[#1e293b]"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {studyGroups.length > 0 ? (
            <select
              value={audienceFilter}
              onChange={(e) => setAudienceFilter(e.target.value)}
              aria-label="Lọc theo nhóm học tập"
              className="h-8 rounded-[6px] border border-[#e2e4e8] bg-white px-2.5 text-[12.5px] text-[#334155]"
            >
              <option value="all">Học sinh lớp</option>
              {studyGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="inline-flex h-8 items-center rounded-[6px] border border-[#e2e4e8] bg-[#f8fafc] px-2.5 text-[12.5px] text-[#475569]">
              Học sinh lớp
            </span>
          )}

          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#858585]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nhập để tìm kiếm..."
              className="h-8 rounded-[6px] border-[#e2e4e8] pl-8 text-[12.5px]"
            />
          </div>

          {selectedIds.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRemindOpen(true)}
              className="h-8 rounded-[6px] border-[#e2e4e8] text-[12.5px]"
            >
              <BellRing className="h-3.5 w-3.5 text-[#2188db]" />
              Nhắc nhở ({selectedIds.length})
            </Button>
          ) : null}

          <Button
            type="button"
            size="sm"
            variant="outline"
            asChild
            className="h-8 rounded-[6px] border-[#e2e4e8] text-[12.5px]"
          >
            <a href={`/api/teacher/classes/${classCode}/assignments/${assignmentId}/export`}>
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#169447]" />
              Xuất dữ liệu
            </a>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => window.print()}
            className="h-8 rounded-[6px] border-[#e2e4e8] text-[12.5px]"
          >
            <Printer className="h-3.5 w-3.5" />
            In
          </Button>
        </div>
      </div>

      {/* Compact Gradebook Table (Spec Section 85) */}
      <div className="overflow-x-auto rounded-[6px] border border-[#e2e4e8] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#e2e4e8] bg-[#f8fafc] text-[12px] font-semibold text-[#64748b]">
              <th className="w-10 px-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả"
                  checked={
                    filtered.length > 0 &&
                    filtered.every((r) => selectedIds.includes(r.studentId))
                  }
                  onChange={toggleAllVisible}
                />
              </th>
              <th className="w-12 px-2 py-2.5">#</th>
              <th className="px-3 py-2.5">Họ và tên</th>
              <th className="px-3 py-2.5">Đã làm</th>
              <th className="px-3 py-2.5">Điểm</th>
              <th className="px-3 py-2.5">Thời lượng</th>
              <th className="px-3 py-2.5">Ngày nộp</th>
              <th className="px-3 py-2.5">Rời khỏi</th>
              <th className="px-3 py-2.5 text-right">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e2e4e8]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-[13px] text-[#858585]">
                  Không có học sinh nào khớp bộ lọc.
                </td>
              </tr>
            ) : (
              filtered.map((row, idx) => {
                const checked = selectedIds.includes(row.studentId);
                return (
                  <tr
                    key={row.studentId}
                    className={cn(
                      "transition-colors",
                      checked ? "bg-[#f0f7fc]" : "hover:bg-[#f8fafc]"
                    )}
                  >
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${row.fullName}`}
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== row.studentId)
                              : [...prev, row.studentId]
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-2.5 text-[#858585]">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {row.avatarUrl ? (
                          <img
                            src={row.avatarUrl}
                            alt={row.fullName}
                            className="h-7 w-7 shrink-0 rounded-full border border-[#e2e4e8] object-cover"
                          />
                        ) : (
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e3f1fc] text-[11px] font-semibold text-[#2188db]">
                            {getInitials(row.fullName)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#1e293b]">
                            {row.fullName}
                          </p>
                          <p className="truncate text-[11.5px] text-[#858585]">
                            {row.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[#334155]">
                      {row.attemptsUsed}/
                      {row.maxAttempts >= 999 ? "∞" : row.maxAttempts}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.status === "not_started" ? (
                        <span className="text-[12px] font-medium text-[#f44336]">
                          Chưa làm
                        </span>
                      ) : row.status === "in_progress" ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[#e3f1fc] px-2 py-0.5 text-[11.5px] font-medium text-[#2188db]">
                          <Clock className="h-3 w-3" />
                          Đang làm
                        </span>
                      ) : row.officialScoreDisplay !== null ? (
                        <span className="font-semibold text-[#1e293b]">
                          {row.officialScoreDisplay}/{row.maxScoreDisplay}
                        </span>
                      ) : (
                        <span className="text-[12px] text-[#64748b]">
                          {isObjective ? "Đã tự động chấm" : "Chờ chấm file"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-[#475569]">
                      {formatDuration(row.durationSeconds)}
                    </td>
                    <td className="px-3 py-2.5 text-[12px] text-[#475569]">
                      {row.submittedAt ? formatDateTime(row.submittedAt) : "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.latestAttemptId ? (
                        <button
                          type="button"
                          onClick={() => void openTimeline(row)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[12px] font-medium transition-colors",
                            row.leaveCount > 0
                              ? "bg-red-50 text-[#f44336] hover:bg-red-100"
                              : "bg-[#f1f5f9] text-[#475569] hover:bg-[#e2e8f0]"
                          )}
                        >
                          {row.leaveCount > 0 ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <History className="h-3 w-3" />
                          )}
                          {row.leaveCount}
                        </button>
                      ) : (
                        <span className="text-[#94a3b8]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {row.canViewSubmission && row.latestAttemptId ? (
                        <Link
                          href={`/teacher/grading/${row.latestAttemptId}`}
                          className="inline-flex items-center gap-1 rounded-[5px] border border-[#e2e4e8] bg-white px-2.5 py-1 text-[12px] font-medium text-[#2188db] hover:bg-[#f0f7fc]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Xem bài
                        </Link>
                      ) : row.status === "in_progress" ? (
                        <span
                          title="Đang làm bài: hệ thống ẩn đáp án học sinh đến khi nộp"
                          className="inline-flex items-center gap-1 text-[11.5px] text-[#858585]"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                          Đang thi
                        </span>
                      ) : (
                        <span className="text-[#94a3b8]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Activity Monitoring History Dialog */}
      <Dialog
        open={Boolean(timelineStudent)}
        onOpenChange={(open) => !open && setTimelineStudent(null)}
      >
        <DialogContent className="max-w-lg rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">
              Lịch sử giám sát — {timelineStudent?.fullName}
            </DialogTitle>
            <DialogDescription className="text-[12px] text-[#858585]">
              Ghi nhận sự kiện rời/quay lại màn hình trong thời gian làm bài. Các tín hiệu này chỉ mang tính tham khảo giám sát, không tự động trừ điểm.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-72 overflow-y-auto ehub-scroll divide-y divide-[#e2e4e8] rounded-[6px] border border-[#e2e4e8]">
            {loadingTimeline ? (
              <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-[#858585]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải nhật ký...
              </div>
            ) : timelineEvents.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[#858585]">
                Chưa có sự kiện rời màn hình nào được ghi nhận.
              </p>
            ) : (
              timelineEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px]"
                >
                  <div>
                    <p className="font-medium text-[#1e293b]">
                      {EVENT_LABELS[ev.eventType] ?? ev.eventType}
                    </p>
                    {ev.durationMs && ev.durationMs > 0 ? (
                      <p className="text-[11.5px] text-[#858585]">
                        Thời gian rời: {Math.round(ev.durationMs / 1000)} giây
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 font-mono text-[11.5px] text-[#64748b]">
                    {formatDateTime(ev.occurredAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Reminder Dialog */}
      <Dialog open={remindOpen} onOpenChange={setRemindOpen}>
        <DialogContent className="max-w-md rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">
              Gửi nhắc nhở làm bài
            </DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Gửi thông báo nhắc làm bài cho {selectedIds.length} học sinh đã chọn.
            </DialogDescription>
          </DialogHeader>
          <textarea
            rows={3}
            value={remindMessage}
            onChange={(e) => setRemindMessage(e.target.value)}
            placeholder="Nhập lời nhắn (tùy chọn)..."
            className="w-full rounded-[6px] border border-[#e2e4e8] p-2.5 text-[13px]"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRemindOpen(false)}
              className="rounded-[6px]"
            >
              Hủy
            </Button>
            <Button
              type="button"
              onClick={handleSendReminder}
              disabled={sendingReminder}
              className="rounded-[6px] bg-[#2188db]"
            >
              {sendingReminder ? "Đang gửi..." : "Gửi nhắc nhở"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
