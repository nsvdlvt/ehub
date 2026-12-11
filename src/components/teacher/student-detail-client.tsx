"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageSquarePlus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { formatDateTime, formatScore, getInitials } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface TeacherNoteRow {
  id: string;
  note: string;
  is_shared_with_student: boolean;
  created_at: string;
  teacher_name: string | null;
}

export function StudentDetailClient({
  classId,
  classCode,
  className,
  student,
  enrolledClasses,
  assignedTasks,
  attemptHistory,
  initialNotes,
}: {
  classId: string;
  classCode?: string;
  className: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    studentCode: string | null;
    rollNumber: string | null;
    joinedAt: string;
  };
  enrolledClasses: Array<{ id: string; name: string; code: string }>;
  assignedTasks: Array<{
    assignmentId: string;
    title: string;
    dueAt: string | null;
    status: string;
    bestScore: number | null;
  }>;
  attemptHistory: Array<{
    attemptId: string;
    assignmentTitle: string;
    status: string;
    totalScore: number;
    maxScore: number;
    pct: number;
    submittedAt: string | null;
  }>;
  initialNotes: TeacherNoteRow[];
}) {
  const router = useRouter();
  const [notes, setNotes] = useState<TeacherNoteRow[]>(initialNotes);
  const [noteText, setNoteText] = useState("");
  const [shareWithStudent, setShareWithStudent] = useState(true);
  const [savingNote, setSavingNote] = useState(false);

  const completedTasks = assignedTasks.filter(
    (t) => t.status === "submitted" || t.status === "graded"
  ).length;
  const avgPct =
    attemptHistory.length > 0
      ? Math.round(
          attemptHistory.reduce((s, a) => s + a.pct, 0) / attemptHistory.length
        )
      : 0;

  const chartData = [...attemptHistory]
    .reverse()
    .map((a, idx) => ({
      name: a.assignmentTitle.slice(0, 14) || `#${idx + 1}`,
      scorePct: a.pct,
    }));

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classId}/students/${student.id}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note: noteText.trim(),
            isSharedWithStudent: shareWithStudent,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu ghi chú");
        return;
      }
      const t = Array.isArray(json.note.teacher) ? json.note.teacher[0] : json.note.teacher;
      setNotes((prev) => [
        {
          id: json.note.id,
          note: json.note.note,
          is_shared_with_student: json.note.is_shared_with_student,
          created_at: json.note.created_at,
          teacher_name: t?.full_name ?? "Bạn",
        },
        ...prev,
      ]);
      setNoteText("");
      toast.success("Đã lưu ghi chú của giáo viên");
      router.refresh();
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classId}/students/${student.id}/notes?noteId=${encodeURIComponent(noteId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa ghi chú");
      return;
    }
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    toast.success("Đã xóa ghi chú");
  };

  const statusLabels: Record<string, string> = {
    graded: "Đã chấm",
    submitted: "Đã nộp",
    in_progress: "Đang làm",
    not_started: "Chưa bắt đầu",
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/teacher/classes/${classCode ?? classId}/students`}
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách học sinh {className}
        </Link>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-lg font-bold text-primary-foreground">
            {getInitials(student.fullName || student.email)}
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{student.fullName}</h1>
            <p className="text-sm text-muted-foreground">
              {student.email}
              {student.rollNumber ? ` • Số BD #${student.rollNumber}` : ""}
              {student.studentCode ? ` • Mã HS: ${student.studentCode}` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <DashboardCard
          title="Bài đã hoàn thành"
          value={`${completedTasks} / ${assignedTasks.length}`}
          subtitle="Bài kiểm tra được giao"
          icon={CheckCircle2}
          tone="accent"
        />
        <DashboardCard
          title="Điểm trung bình"
          value={`${avgPct}%`}
          subtitle={`${attemptHistory.length} lượt đã nộp`}
          icon={Award}
          tone="primary"
        />
        <DashboardCard
          title="Lớp đang theo học"
          value={enrolledClasses.length}
          subtitle={`Lớp chính: ${className}`}
          icon={BookOpen}
          tone="violet"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Progress Chart */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Kết quả học tập theo thời gian</CardTitle>
            <CardDescription>Xu hướng phần trăm điểm qua các bài kiểm tra đã nộp</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Chưa có lượt làm bài nào hoàn thành.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="name" fontSize={12} />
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

        {/* Enrolled Classes */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Các lớp đang theo học</CardTitle>
            <CardDescription>Tham gia {formatDateTime(student.joinedAt)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {enrolledClasses.map((cls) => (
              <Link
                key={cls.id}
                href={`/teacher/classes/${cls.code}/students`}
                className="flex items-center justify-between rounded-xl border border-border p-3 text-sm hover:bg-muted/40"
              >
                <span className="font-medium">{cls.name}</span>
                <Badge variant="outline" className="font-mono text-xs">
                  {cls.code}
                </Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Assigned Tasks */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4" />
              Bài được giao ({assignedTasks.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {assignedTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có bài nào được giao.</p>
            ) : (
              assignedTasks.map((t) => (
                <div
                  key={t.assignmentId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Hạn nộp: {formatDateTime(t.dueAt)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      t.status === "graded"
                        ? "success"
                        : t.status === "submitted"
                          ? "warning"
                          : "secondary"
                    }
                    className="shrink-0"
                  >
                    {statusLabels[t.status] ?? t.status.replace("_", " ")}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Attempt History */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lịch sử làm bài kiểm tra</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {attemptHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có lượt nộp bài nào.</p>
            ) : (
              attemptHistory.map((att) => (
                <div
                  key={att.attemptId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{att.assignmentTitle}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(att.submittedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {formatScore(att.totalScore, att.maxScore)}
                    </span>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teacher/grading/${att.attemptId}`}>Xem lại</Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Teacher Comments / Notes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquarePlus className="h-4 w-4" />
            Ghi chú & Nhận xét của giáo viên
          </CardTitle>
          <CardDescription>
            Ghi nhận nhận xét hoặc đánh giá quá trình học tập của {student.fullName}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleAddNote} className="space-y-3">
            <Textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Viết nhận xét hoặc ghi chú tiến độ học tập..."
              required
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <Switch
                  checked={shareWithStudent}
                  onCheckedChange={setShareWithStudent}
                />
                Hiển thị cho học sinh
              </label>
              <Button type="submit" size="sm" disabled={savingNote}>
                {savingNote ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Thêm ghi chú
              </Button>
            </div>
          </form>

          <div className="divide-y divide-border">
            {notes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có nhận xét nào của giáo viên.</p>
            ) : (
              notes.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <p className="text-sm whitespace-pre-wrap">{n.note}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{n.teacher_name ?? "Giáo viên"}</span>
                      <span>• {formatDateTime(n.created_at)}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {n.is_shared_with_student ? "Đã chia sẻ" : "Riêng tư"}
                      </Badge>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDeleteNote(n.id)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
