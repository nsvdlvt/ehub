"use client";

import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowLeft, Award, BarChart3, Download, TrendingDown, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";
import type { AssignmentSummaryStats } from "@/features/analytics/metrics";

export interface StudentPerformanceRow {
  attemptId: string;
  studentName: string;
  studentEmail: string;
  status: string;
  totalScore: number;
  maxScore: number;
  submittedAt: string | null;
}

export function AnalyticsClient({
  assignmentId,
  assignmentTitle,
  stats,
  questionAccuracy,
  studentRows,
}: {
  assignmentId: string;
  assignmentTitle: string;
  stats: AssignmentSummaryStats;
  questionAccuracy: Array<{ label: string; accuracyPct: number }>;
  studentRows: StudentPerformanceRow[];
}) {
  const statusLabels: Record<string, string> = {
    submitted: "Đã nộp",
    auto_submitted: "Tự động nộp",
    graded: "Đã chấm",
  };

  const handleExportCsv = () => {
    const header = ["Họ tên học sinh", "Email", "Trạng thái", "Điểm", "Điểm tối đa", "Thời gian nộp"];
    const lines = studentRows.map((r) => [
      `"${r.studentName.replace(/"/g, '""')}"`,
      `"${r.studentEmail}"`,
      statusLabels[r.status] ?? r.status,
      r.totalScore,
      r.maxScore,
      r.submittedAt ?? "",
    ]);
    const csv = "\uFEFF" + [header.join(","), ...lines.map((l) => l.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${assignmentTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-ket-qua.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: DataTableColumn<StudentPerformanceRow>[] = [
    {
      key: "student",
      header: "Học sinh",
      render: (r) => (
        <div>
          <p className="font-medium">{r.studentName}</p>
          <p className="text-xs text-muted-foreground">{r.studentEmail}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (r) => (
        <Badge
          variant={r.status === "graded" ? "success" : "warning"}
        >
          {statusLabels[r.status] ?? r.status.replace("_", " ")}
        </Badge>
      ),
    },
    {
      key: "score",
      header: "Điểm",
      render: (r) => (
        <span className="font-semibold">{formatScore(r.totalScore, r.maxScore)}</span>
      ),
    },
    {
      key: "submitted",
      header: "Thời gian nộp",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatDateTime(r.submittedAt)}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      className: "text-right",
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/teacher/grading/${r.attemptId}`}>Xem lại</Link>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={`/teacher/assignments/${assignmentId}`}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại bài giao
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">
            Kết quả & Phân tích — {assignmentTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            Phân bố điểm số, độ chính xác từng câu hỏi và xuất bảng điểm CSV.
          </p>
        </div>
        <Button variant="outline" onClick={handleExportCsv} disabled={studentRows.length === 0}>
          <Download className="h-4 w-4" />
          Xuất CSV
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardCard
          title="Điểm trung bình"
          value={stats.averageScore}
          subtitle="Trên các lượt đã nộp"
          icon={Award}
          tone="primary"
        />
        <DashboardCard
          title="Điểm cao nhất"
          value={stats.highestScore}
          subtitle="Bài điểm cao nhất"
          icon={TrendingUp}
          tone="accent"
        />
        <DashboardCard
          title="Điểm thấp nhất"
          value={stats.lowestScore}
          subtitle="Bài điểm thấp nhất"
          icon={TrendingDown}
          tone="amber"
        />
        <DashboardCard
          title="Tỷ lệ hoàn thành"
          value={`${stats.completionRate}%`}
          subtitle={`${studentRows.length} bài đã nộp`}
          icon={Users}
          tone="violet"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Phân bố điểm số</CardTitle>
            <CardDescription>Số bài nộp theo từng khoảng phần trăm</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.distribution}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="bucket" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="count" name="Số bài" fill="#4f46e5" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Độ chính xác từng câu (%)</CardTitle>
            <CardDescription>Tỷ lệ phần trăm học sinh trả lời đúng ở mỗi câu</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {questionAccuracy.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Chưa có câu hỏi nào được chấm.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={questionAccuracy}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" fontSize={12} />
                  <YAxis domain={[0, 100]} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="accuracyPct" name="Tỷ lệ đúng (%)" fill="#0d9488" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Student Performance Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Kết quả làm bài của học sinh</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            data={studentRows}
            columns={columns}
            keyExtractor={(r) => r.attemptId}
            emptyState={
              <EmptyState
                icon={BarChart3}
                title="Chưa có bài nộp nào"
                description="Dữ liệu phân tích sẽ tự động hiển thị ngay khi học sinh nộp bài thi."
              />
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
