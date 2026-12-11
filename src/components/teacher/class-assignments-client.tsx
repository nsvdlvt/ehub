"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Layers,
  Plus,
  Radio,
  Sparkles,
  Users,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/search-input";
import { formatDateTime } from "@/lib/utils/cn";
import type { AssignmentMode } from "@/types/database";

export interface TeacherClassAssignmentRow {
  id: string;
  title: string;
  description: string | null;
  assignment_mode: AssignmentMode;
  status: "draft" | "published" | "closed" | "archived";
  is_timed: boolean;
  duration_minutes: number;
  max_attempts: number;
  starts_at: string | null;
  due_at: string | null;
  created_at: string;
  teacher_name: string;
  class_name: string;
  submitted_count: number;
  not_submitted_count: number;
  needs_grading_count: number;
  avg_score_pct: number | null;
  question_count: number;
  file_count: number;
}

type FilterTab = "all" | "ongoing" | "upcoming" | "ended" | "draft" | "needs_grading";

const MODE_LABELS: Record<AssignmentMode, { label: string; icon: typeof Sparkles }> = {
  interactive: { label: "Câu hỏi tương tác", icon: Sparkles },
  interactive_import: { label: "Tách câu hỏi từ file", icon: Sparkles },
  interactive_manual: { label: "Tạo câu hỏi thủ công", icon: Sparkles },
  original_document: { label: "Giữ nguyên file gốc", icon: FileText },
  mixed: { label: "Kết hợp tài liệu & câu hỏi", icon: Layers },
};

const STATUS_LABELS: Record<string, string> = {
  published: "Đang mở",
  draft: "Bản nháp",
  closed: "Đã kết thúc",
  archived: "Lưu trữ",
};

export function ClassAssignmentsClient({
  classCode,
  className,
  assignments,
}: {
  classCode: string;
  className: string;
  assignments: TeacherClassAssignmentRow[];
}) {
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [nowTs] = useState(() => Date.now());

  const categorize = (a: TeacherClassAssignmentRow) => {
    const startTs = a.starts_at ? new Date(a.starts_at).getTime() : null;
    const dueTs = a.due_at ? new Date(a.due_at).getTime() : null;
    const isDraft = a.status === "draft";
    const isUpcoming = a.status === "published" && startTs !== null && startTs > nowTs;
    const isEnded =
      a.status === "closed" ||
      a.status === "archived" ||
      (a.status === "published" && dueTs !== null && dueTs < nowTs);
    const isOngoing = a.status === "published" && !isUpcoming && !isEnded;
    const needsGrading = a.needs_grading_count > 0;
    return { isDraft, isUpcoming, isEnded, isOngoing, needsGrading };
  };

  const tabCounts = useMemo(() => {
    const counts: Record<FilterTab, number> = {
      all: assignments.length,
      ongoing: 0,
      upcoming: 0,
      ended: 0,
      draft: 0,
      needs_grading: 0,
    };
    for (const a of assignments) {
      const c = categorize(a);
      if (c.isOngoing) counts.ongoing += 1;
      if (c.isUpcoming) counts.upcoming += 1;
      if (c.isEnded) counts.ended += 1;
      if (c.isDraft) counts.draft += 1;
      if (c.needsGrading) counts.needs_grading += 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignments, nowTs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      const c = categorize(a);
      if (tab === "ongoing" && !c.isOngoing) return false;
      if (tab === "upcoming" && !c.isUpcoming) return false;
      if (tab === "ended" && !c.isEnded) return false;
      if (tab === "draft" && !c.isDraft) return false;
      if (tab === "needs_grading" && !c.needsGrading) return false;
      if (q) {
        return (
          a.title.toLowerCase().includes(q) ||
          (a.description ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignments, tab, search, nowTs]);

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: "all", label: `Tất cả (${tabCounts.all})` },
    { id: "ongoing", label: `Đang diễn ra (${tabCounts.ongoing})` },
    { id: "upcoming", label: `Sắp diễn ra (${tabCounts.upcoming})` },
    { id: "ended", label: `Đã kết thúc (${tabCounts.ended})` },
    { id: "draft", label: `Bản nháp (${tabCounts.draft})` },
    { id: "needs_grading", label: `Cần chấm (${tabCounts.needs_grading})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bài tập lớp {className}</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý toàn bộ bài tập tương tác, bài kiểm tra và bài tập giữ nguyên tài liệu gốc trong lớp.
          </p>
        </div>
        <Button asChild>
          <Link href={`/teacher/classes/${classCode}/assignments/create`}>
            <Plus className="h-4 w-4" />
            Tạo bài tập
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="w-full lg:w-72">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Tìm theo tên hoặc mô tả..."
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            assignments.length === 0
              ? "Chưa có bài tập nào trong lớp"
              : "Không có bài tập phù hợp với bộ lọc"
          }
          description={
            assignments.length === 0
              ? "Tạo bài tập bằng file DOCX/PDF tự tách câu hỏi, soạn thủ công hoặc giao nguyên tài liệu gốc."
              : "Thử chuyển tab trạng thái hoặc xóa từ khóa tìm kiếm."
          }
          action={
            <Button asChild>
              <Link href={`/teacher/classes/${classCode}/assignments/create`}>
                <Plus className="h-4 w-4" />
                Tạo bài tập ngay
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => {
            const modeMeta = MODE_LABELS[item.assignment_mode] ?? MODE_LABELS.interactive;
            const ModeIcon = modeMeta.icon;
            return (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="text-base truncate">{item.title}</CardTitle>
                      {item.description ? (
                        <CardDescription className="mt-1 line-clamp-2">
                          {item.description}
                        </CardDescription>
                      ) : null}
                    </div>
                    <Badge
                      variant={
                        item.status === "published"
                          ? "success"
                          : item.status === "closed"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {STATUS_LABELS[item.status] ?? item.status}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <Badge variant="outline" className="gap-1">
                      <ModeIcon className="h-3 w-3" />
                      {modeMeta.label}
                    </Badge>
                    <Badge variant="outline" className="gap-1">
                      <Clock className="h-3 w-3" />
                      {item.is_timed ? `${item.duration_minutes} phút` : "Không giới hạn giờ"}
                    </Badge>
                    {item.needs_grading_count > 0 ? (
                      <Badge variant="warning">
                        {item.needs_grading_count} bài cần chấm
                      </Badge>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs">
                    <div>
                      <p className="text-muted-foreground">Lớp / Giáo viên</p>
                      <p className="font-medium truncate">
                        {item.class_name} • {item.teacher_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Đã nộp / Chưa nộp</p>
                      <p className="font-medium flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-primary" />
                        {item.submitted_count} đã nộp • {item.not_submitted_count} chưa nộp
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Bắt đầu</p>
                      <p className="font-medium">
                        {item.starts_at ? formatDateTime(item.starts_at) : "Mở ngay"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Deadline</p>
                      <p className="font-medium">
                        {item.due_at ? formatDateTime(item.due_at) : "Không giới hạn"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {item.question_count > 0 ? `${item.question_count} câu hỏi` : ""}
                      {item.question_count > 0 && item.file_count > 0 ? " • " : ""}
                      {item.file_count > 0 ? `${item.file_count} tệp đính kèm` : ""}
                    </span>
                    {item.avg_score_pct !== null ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        Điểm TB: {item.avg_score_pct}%
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" asChild className="flex-1">
                      <Link href={`/teacher/classes/${classCode}/assignments/${item.id}`}>
                        Quản lý &amp; Chấm bài
                      </Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/teacher/classes/${classCode}/assignments/${item.id}/monitor`}>
                        <Radio className="h-3.5 w-3.5" />
                        Theo dõi
                      </Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/teacher/results/${item.id}`}>
                        <BarChart3 className="h-3.5 w-3.5" />
                        Thống kê
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
