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
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, formatScore } from "@/lib/utils/cn";

export interface ExamQuestionStat {
  questionId: string;
  label: string;
  promptPreview: string;
  totalAttempts: number;
  correctCount: number;
  accuracyPct: number;
}

export interface ExamStudentResultRow {
  attemptId: string;
  studentName: string;
  studentEmail: string;
  assignmentTitle: string;
  status: string;
  totalScore: number;
  maxScore: number;
  submittedAt: string | null;
}

export function ExamStatisticsClient({
  examId,
  examTitle,
  totalAssigned,
  completedCount,
  notCompletedCount,
  averageScore,
  highestScore,
  lowestScore,
  completionRate,
  distribution,
  questionStats,
  studentResults,
}: {
  examId: string;
  examTitle: string;
  totalAssigned: number;
  completedCount: number;
  notCompletedCount: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  completionRate: number;
  distribution: Array<{ bucket: string; count: number }>;
  questionStats: ExamQuestionStat[];
  studentResults: ExamStudentResultRow[];
}) {
  const mostMissed = [...questionStats]
    .filter((q) => q.totalAttempts > 0)
    .sort((a, b) => a.accuracyPct - b.accuracyPct)
    .slice(0, 5);

  const statusLabels: Record<string, string> = {
    submitted: "Đã nộp",
    auto_submitted: "Tự động nộp",
    graded: "Đã chấm",
  };

  const handleExportCsv = () => {
    const header = [
      "Họ tên học sinh",
      "Email",
      "Bài giao",
      "Trạng thái",
      "Điểm",
      "Điểm tối đa",
      "Thời gian nộp",
    ];
    const rows = studentResults.map((r) => [
      `"${r.studentName.replace(/"/g, '""')}"`,
      `"${r.studentEmail}"`,
      `"${r.assignmentTitle.replace(/"/g, '""')}"`,
      statusLabels[r.status] ?? r.status,
      r.totalScore,
      r.maxScore,
      r.submittedAt ?? "",
    ]);
    const csv = "\uFEFF" + [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${examTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-thong-ke.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: DataTableColumn<ExamStudentResultRow>[] = [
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
      key: "assignment",
      header: "Bài giao",
      render: (r) => <span className="text-xs text-muted-foreground">{r.assignmentTitle}</span>,
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (r) => (
        <Badge variant={r.status === "graded" ? "success" : "warning"}>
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
        <span className="text-xs text-muted-foreground">{formatDateTime(r.submittedAt)}</span>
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
            href="/teacher/exams"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách đề thi
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">
            Thống kê đề thi — {examTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            Phân tích kết quả chi tiết trên tất cả học sinh được giao và các lượt làm bài.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/teacher/exams/${examId}/edit`}>Chỉnh sửa đề thi</Link>
          </Button>
          <Button onClick={handleExportCsv} disabled={studentResults.length === 0}>
            <Download className="h-4 w-4" />
            Xuất Excel / CSV
          </Button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <DashboardCard
          title="Học sinh được giao"
          value={totalAssigned}
          subtitle={`${completedCount} đã nộp • ${notCompletedCount} chưa nộp`}
          icon={Users}
          tone="primary"
        />
        <DashboardCard
          title="Tỷ lệ hoàn thành"
          value={`${completionRate}%`}
          subtitle={`${completedCount} / ${totalAssigned} đã nộp`}
          icon={CheckCircle2}
          tone="accent"
        />
        <DashboardCard
          title="Điểm trung bình"
          value={averageScore}
          subtitle="Điểm trung bình"
          icon={Award}
          tone="violet"
        />
        <DashboardCard
          title="Điểm cao nhất"
          value={highestScore}
          subtitle="Kết quả cao nhất"
          icon={TrendingUp}
          tone="accent"
        />
        <DashboardCard
          title="Điểm thấp nhất"
          value={lowestScore}
          subtitle="Kết quả thấp nhất"
          icon={TrendingDown}
          tone="amber"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Phân bố điểm số</CardTitle>
            <CardDescription>Số bài nộp theo từng khoảng phần trăm điểm</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distribution}>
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
            <CardTitle className="text-base">Tỷ lệ trả lời đúng theo câu (%)</CardTitle>
            <CardDescription>Độ chính xác trên từng câu hỏi của đề thi</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {questionStats.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Chưa có câu trả lời nào được chấm.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={questionStats}>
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

      {/* Most Missed Questions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Các câu hỏi sai nhiều nhất
          </CardTitle>
          <CardDescription>
            Những câu hỏi có tỷ lệ đúng thấp nhất — phù hợp để ôn tập trên lớp.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mostMissed.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có đủ dữ liệu chấm điểm để thống kê các câu hay sai.
            </p>
          ) : (
            <div className="space-y-3">
              {mostMissed.map((q) => (
                <div
                  key={q.questionId}
                  className="flex flex-col gap-2 rounded-xl border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{q.label}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {q.correctCount}/{q.totalAttempts} đúng
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium">{q.promptPreview}</p>
                  </div>
                  <Badge
                    variant={q.accuracyPct < 50 ? "destructive" : "warning"}
                    className="shrink-0 self-start sm:self-center"
                  >
                    {q.accuracyPct}% chính xác
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detailed Student Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Kết quả chi tiết theo học sinh</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            data={studentResults}
            columns={columns}
            keyExtractor={(r) => r.attemptId}
            emptyState={
              <EmptyState
                icon={Users}
                title="Chưa có lượt làm bài nào hoàn thành"
                description="Khi học sinh nộp bài sử dụng đề thi này, điểm chi tiết sẽ hiển thị tại đây."
              />
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
