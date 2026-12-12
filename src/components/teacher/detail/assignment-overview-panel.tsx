"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  releaseAssignmentResultsAction,
  toggleAssignmentStatusAction,
} from "@/app/(teacher-class)/teacher/classes/[id]/assignments/[assignmentId]/actions";

export interface OverviewStatsData {
  assignedCount: number;
  notStartedCount: number;
  inProgressCount: number;
  submittedCount: number;
  completionRatePct: number;
  avgScoreDisplay: string;
  highestScoreDisplay: string;
  lowestScoreDisplay: string;
  maxScoreDisplay: string;
  avgDurationLabel: string;
  buckets: Array<{ label: string; count: number; pct: number }>;
  status: string;
  resultsReleased: boolean;
}

export function AssignmentOverviewPanel({
  classCode,
  assignmentId,
  stats,
}: {
  classCode: string;
  assignmentId: string;
  stats: OverviewStatsData;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const handleToggleStatus = () => {
    const next = stats.status === "closed" ? "published" : "closed";
    startTransition(async () => {
      const res = await toggleAssignmentStatusAction(classCode, assignmentId, next);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(
        next === "closed" ? "Đã đóng nhận bài tập" : "Đã mở lại nhận bài tập"
      );
      router.refresh();
    });
  };

  const handleRelease = () => {
    startTransition(async () => {
      const res = await releaseAssignmentResultsAction(classCode, assignmentId);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Đã công bố kết quả cho học sinh");
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      {/* Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#e2e4e8] bg-white px-4 py-3">
        <div className="flex items-center gap-3 text-[13px]">
          <span className="font-medium text-[#64748b]">Trạng thái:</span>
          <span className="rounded bg-[#e3f1fc] px-2 py-0.5 text-[12px] font-semibold text-[#2188db]">
            {stats.status === "closed" ? "Đã đóng nhận bài" : "Đang mở làm bài"}
          </span>
          <span className="rounded bg-[#f1f5f9] px-2 py-0.5 text-[12px] font-medium text-[#475569]">
            {stats.resultsReleased ? "Đã công bố kết quả" : "Theo cấu hình công bố"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!stats.resultsReleased ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRelease}
              disabled={pending}
              className="h-8 rounded-[6px] border-[#e2e4e8] text-[12.5px]"
            >
              Công bố điểm ngay
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant={stats.status === "closed" ? "default" : "outline"}
            onClick={handleToggleStatus}
            disabled={pending}
            className="h-8 rounded-[6px] text-[12.5px]"
          >
            {stats.status === "closed" ? "Mở lại bài tập" : "Đóng nhận bài"}
          </Button>
        </div>
      </div>

      {/* Compact Real Metrics Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-3.5">
          <p className="text-[12px] text-[#858585]">Học sinh được giao</p>
          <p className="mt-1 text-[20px] font-bold text-[#1e293b]">
            {stats.assignedCount}
          </p>
          <p className="mt-1 text-[11.5px] text-[#64748b]">
            Tỷ lệ hoàn thành: {stats.completionRatePct}%
          </p>
        </div>

        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-3.5">
          <p className="text-[12px] text-[#858585]">Đã nộp / Đang làm / Chưa làm</p>
          <p className="mt-1 text-[18px] font-bold text-[#1e293b]">
            <span className="text-[#169447]">{stats.submittedCount}</span>
            {" / "}
            <span className="text-[#2188db]">{stats.inProgressCount}</span>
            {" / "}
            <span className="text-[#f44336]">{stats.notStartedCount}</span>
          </p>
        </div>

        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-3.5">
          <p className="text-[12px] text-[#858585]">Điểm trung bình</p>
          <p className="mt-1 text-[20px] font-bold text-[#2188db]">
            {stats.avgScoreDisplay}
            <span className="text-[13px] font-medium text-[#858585]">
              /{stats.maxScoreDisplay}
            </span>
          </p>
        </div>

        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-3.5">
          <p className="text-[12px] text-[#858585]">Cao nhất / Thấp nhất</p>
          <p className="mt-1 text-[18px] font-bold text-[#1e293b]">
            <span className="text-[#169447]">{stats.highestScoreDisplay}</span>
            {" / "}
            <span className="text-[#64748b]">{stats.lowestScoreDisplay}</span>
          </p>
        </div>

        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-3.5">
          <p className="text-[12px] text-[#858585]">Thời lượng trung bình</p>
          <p className="mt-1 text-[18px] font-bold text-[#1e293b]">
            {stats.avgDurationLabel}
          </p>
        </div>
      </div>

      {/* Score Distribution */}
      <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-4">
        <h2 className="mb-3 text-[14px] font-semibold text-[#1e293b]">
          Phân bố điểm chính thức
        </h2>
        <div className="space-y-2.5">
          {stats.buckets.map((b) => (
            <div key={b.label} className="grid grid-cols-[120px_1fr_70px] items-center gap-3 text-[12.5px]">
              <span className="font-medium text-[#334155]">{b.label}</span>
              <div className="h-3 w-full overflow-hidden rounded-full bg-[#e2e4e8]">
                <div
                  className="h-full rounded-full bg-[#2188db]"
                  style={{ width: `${b.pct}%` }}
                />
              </div>
              <span className="text-right font-medium text-[#475569]">
                {b.count} HS
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
