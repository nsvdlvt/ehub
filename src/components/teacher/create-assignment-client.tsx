"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RESULT_VISIBILITY_LABELS } from "@/constants/app";
import type { ResultVisibilityMode } from "@/types/database";
import { toast } from "sonner";

export function CreateAssignmentClient({
  exams,
  classes,
  students,
  preselectedExamId,
  preselectedClassId,
}: {
  exams: Array<{ id: string; title: string; default_duration_minutes: number }>;
  classes: Array<{ id: string; name: string; code: string }>;
  students: Array<{ id: string; full_name: string; email: string }>;
  preselectedExamId?: string;
  preselectedClassId?: string;
}) {
  const router = useRouter();
  const initialExam =
    exams.find((e) => e.id === preselectedExamId) ?? exams[0] ?? null;

  const [examId, setExamId] = useState(initialExam?.id ?? "");
  const [title, setTitle] = useState(initialExam ? `Bài giao: ${initialExam.title}` : "");
  const [instructions, setInstructions] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(
    initialExam?.default_duration_minutes ?? 45
  );
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [resultVisibility, setResultVisibility] = useState<ResultVisibilityMode>(
    "immediate_with_answers"
  );
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    preselectedClassId ? [preselectedClassId] : []
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const toggleClass = (id: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examId) {
      toast.error("Vui lòng chọn một đề thi.");
      return;
    }
    if (selectedClassIds.length === 0 && selectedStudentIds.length === 0) {
      toast.error("Vui lòng chọn ít nhất một lớp hoặc một học sinh.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/teacher/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId,
          title,
          instructions,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
          durationMinutes,
          maxAttempts,
          shuffleQuestions,
          shuffleOptions,
          resultVisibility,
          classIds: selectedClassIds,
          studentIds: selectedStudentIds,
          publishImmediately,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo bài giao");
        return;
      }
      toast.success(
        publishImmediately ? "Đã giao bài thi cho học sinh!" : "Đã lưu bài giao dưới dạng bản nháp"
      );
      router.push(`/teacher/assignments/${json.assignment.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/teacher/assignments"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách bài giao
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Tạo bài giao</h1>
        <p className="text-sm text-muted-foreground">
          Khóa phiên bản đề thi, chọn lớp hoặc học sinh nhận bài và thiết lập lịch thi cùng chế độ hiển thị kết quả.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Đề thi & Lịch thi</CardTitle>
            <CardDescription>
              Khi giao bài, phiên bản đề thi hiện tại sẽ được khóa để đảm bảo tính nhất quán khi chấm điểm.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Chọn đề thi</Label>
              <Select
                value={examId}
                onValueChange={(id) => {
                  setExamId(id);
                  const found = exams.find((e) => e.id === id);
                  if (found) {
                    setDurationMinutes(found.default_duration_minutes);
                    if (!title) setTitle(`Bài giao: ${found.title}`);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Chọn một đề thi" />
                </SelectTrigger>
                <SelectContent>
                  {exams.map((ex) => (
                    <SelectItem key={ex.id} value={ex.id}>
                      {ex.title} ({ex.default_duration_minutes} phút)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="a-title">Tiêu đề bài giao</Label>
              <Input
                id="a-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="a-start">Thời gian mở đề (tùy chọn)</Label>
                <Input
                  id="a-start"
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-due">Hạn nộp (tùy chọn)</Label>
                <Input
                  id="a-due"
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="a-dur">Thời lượng (phút)</Label>
                <Input
                  id="a-dur"
                  type="number"
                  min={1}
                  max={480}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 45)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-att">Số lượt làm tối đa</Label>
                <Input
                  id="a-att"
                  type="number"
                  min={1}
                  max={20}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value) || 1)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Hiển thị kết quả</Label>
                <Select
                  value={resultVisibility}
                  onValueChange={(v) => setResultVisibility(v as ResultVisibilityMode)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(RESULT_VISIBILITY_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="a-inst">Hướng dẫn bài giao (tùy chọn)</Label>
              <Textarea
                id="a-inst"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Các quy định hoặc ghi chú thêm cho học sinh..."
              />
            </div>

            <div className="grid gap-4 pt-2 sm:grid-cols-3">
              <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
                <span>Trộn câu hỏi</span>
                <Switch checked={shuffleQuestions} onCheckedChange={setShuffleQuestions} />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
                <span>Trộn đáp án</span>
                <Switch checked={shuffleOptions} onCheckedChange={setShuffleOptions} />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
                <span>Giao ngay</span>
                <Switch
                  checked={publishImmediately}
                  onCheckedChange={setPublishImmediately}
                />
              </label>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lớp & Học sinh nhận bài</CardTitle>
            <CardDescription>
              Chọn một hoặc nhiều lớp học và/hoặc từng học sinh trong lớp của bạn.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Lớp học (đã chọn {selectedClassIds.length})</Label>
              {classes.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Chưa có lớp học nào.{" "}
                  <Link href="/teacher/classes" className="text-primary underline">
                    Hãy tạo lớp học trước
                  </Link>
                  .
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {classes.map((cls) => {
                    const checked = selectedClassIds.includes(cls.id);
                    return (
                      <label
                        key={cls.id}
                        className={`flex items-center gap-2.5 rounded-xl border p-3 text-sm cursor-pointer transition-colors ${
                          checked
                            ? "border-primary bg-primary/10"
                            : "border-border hover:bg-muted/40"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleClass(cls.id)}
                          className="h-4 w-4 accent-primary"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{cls.name}</p>
                          <p className="text-xs text-muted-foreground font-mono">
                            {cls.code}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {students.length > 0 ? (
              <div className="space-y-2">
                <Label>
                  Học sinh bổ sung (đã chọn {selectedStudentIds.length})
                </Label>
                <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                  {students.map((stu) => {
                    const checked = selectedStudentIds.includes(stu.id);
                    return (
                      <label
                        key={stu.id}
                        className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer ${
                          checked ? "border-primary bg-primary/10" : "border-border"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(stu.id)}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {stu.full_name || stu.email}
                          </p>
                          <p className="truncate text-muted-foreground">{stu.email}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {publishImmediately ? "Giao bài thi" : "Lưu bản nháp bài giao"}
        </Button>
      </form>
    </div>
  );
}
