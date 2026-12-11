"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, CheckCircle2, Flame, Target, TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { DashboardCard } from "@/components/shared/dashboard-card";

export function StudentProgressClient({
  totalCompleted,
  totalAssigned,
  averagePct,
  completionRate,
  subjectStats,
  timeline,
  standoutSubjects,
  weakTopics,
}: {
  totalCompleted: number;
  totalAssigned: number;
  averagePct: number;
  completionRate: number;
  subjectStats: Array<{ subject: string; avgPct: number; count: number }>;
  timeline: Array<{ label: string; scorePct: number; date: string }>;
  standoutSubjects: Array<{ subject: string; avgPct: number }>;
  weakTopics: Array<{ topic: string; accuracyPct: number; attempts: number }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Tiến độ học tập của tôi</h1>
        <p className="text-sm text-muted-foreground">
          Theo dõi tỷ lệ hoàn thành, kết quả theo môn học, xu hướng điểm và các chủ đề cần ôn tập.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardCard
          title="Bài đã hoàn thành"
          value={totalCompleted}
          subtitle={`Trên tổng ${totalAssigned} bài được giao`}
          icon={CheckCircle2}
          tone="accent"
        />
        <DashboardCard
          title="Điểm trung bình"
          value={`${averagePct}%`}
          subtitle="Trên các bài đã công bố"
          icon={Award}
          tone="primary"
        />
        <DashboardCard
          title="Tỷ lệ hoàn thành"
          value={`${completionRate}%`}
          subtitle="Mức độ chuyên cần làm bài"
          icon={TrendingUp}
          tone="violet"
        />
        <DashboardCard
          title="Môn thế mạnh"
          value={standoutSubjects.length}
          subtitle={
            standoutSubjects[0]
              ? `Cao nhất: ${standoutSubjects[0].subject} (${standoutSubjects[0].avgPct}%)`
              : "Hoàn thành thêm bài thi"
          }
          icon={Flame}
          tone="amber"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tiến bộ theo thời gian</CardTitle>
            <CardDescription>Biểu đồ phần trăm điểm qua các bài thi gần đây</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {timeline.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Hoàn thành các bài thi để xem biểu đồ tiến bộ điểm số.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeline}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" fontSize={12} />
                  <YAxis domain={[0, 100]} fontSize={12} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="scorePct"
                    name="Điểm (%)"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Điểm trung bình theo môn học</CardTitle>
            <CardDescription>So sánh giữa các môn học bạn đang tham gia</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {subjectStats.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Thống kê theo môn học sẽ hiển thị khi có điểm được công bố.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectStats}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="subject" fontSize={12} />
                  <YAxis domain={[0, 100]} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="avgPct" name="Trung bình (%)" fill="#0d9488" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Standout Subjects & Areas to Improve */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Flame className="h-4 w-4 text-emerald-500" />
              Môn học nổi bật
            </CardTitle>
            <CardDescription>Các môn có điểm trung bình từ 75% trở lên</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {standoutSubjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Tiếp tục hoàn thành các bài thi để ghi nhận môn học thế mạnh.
              </p>
            ) : (
              standoutSubjects.map((s) => (
                <div key={s.subject} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{s.subject}</span>
                    <Badge variant="success">{s.avgPct}%</Badge>
                  </div>
                  <Progress value={s.avgPct} className="h-2" />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="h-4 w-4 text-amber-500" />
              Chủ đề cần ôn tập
            </CardTitle>
            <CardDescription>
              Các chủ đề có tỷ lệ trả lời đúng thấp hơn trong bài thi đã công bố đáp án
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {weakTopics.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Chưa có chủ đề nào cần lưu ý dựa trên các bài thi đã mở đáp án.
              </p>
            ) : (
              weakTopics.map((t) => (
                <div
                  key={t.topic}
                  className="flex items-center justify-between rounded-xl border border-border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{t.topic}</p>
                    <p className="text-xs text-muted-foreground">
                      Đã xem lại {t.attempts} câu hỏi
                    </p>
                  </div>
                  <Badge variant={t.accuracyPct < 50 ? "destructive" : "warning"}>
                    {t.accuracyPct}% chính xác
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
