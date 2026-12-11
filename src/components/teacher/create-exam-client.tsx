"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

export function CreateExamClient({
  subjects,
  grades,
  classId,
  classCode,
  className,
}: {
  subjects: Array<{ id: string; name: string }>;
  grades: Array<{ id: string; name: string }>;
  classId?: string;
  classCode?: string;
  className?: string;
}) {
  const classSlug = classCode ?? classId;
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [subjectId, setSubjectId] = useState("none");
  const [gradeId, setGradeId] = useState("none");
  const [duration, setDuration] = useState(45);
  const [tags, setTags] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/teacher/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          instructions,
          classId: classId ?? null,
          subjectId: subjectId === "none" ? null : subjectId,
          gradeId: gradeId === "none" ? null : gradeId,
          defaultDurationMinutes: duration,
          questionBankTags: tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo đề thi");
        return;
      }
      toast.success("Đã tạo đề thi. Hãy thêm câu hỏi ngay!");
      router.push(
        classSlug
          ? `/teacher/classes/${classSlug}/exams/${json.exam.id}`
          : `/teacher/exams/${json.exam.id}/edit`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href={classSlug ? `/teacher/classes/${classSlug}/exams` : "/teacher/exams"}
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {classId
            ? `Quay lại bài kiểm tra của lớp${className ? ` ${className}` : ""}`
            : "Quay lại danh sách đề thi"}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {classId ? "Tạo bài kiểm tra cho lớp" : "Tạo đề thi mới"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {className
            ? `Đề thi sẽ được gắn trực tiếp với lớp ${className}. Sau khi tạo, bạn có thể soạn câu hỏi và giao cho lớp.`
            : "Thiết lập thông tin cơ bản cho đề thi trước, sau đó soạn câu hỏi trong trình chỉnh sửa."}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Thông tin đề thi</CardTitle>
          <CardDescription>
            Mỗi đề thi sẽ tự động lưu các phiên bản cố định sau khi được giao bài.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="title">Tên đề thi</Label>
              <Input
                id="title"
                placeholder="Kiểm tra giữa kỳ — Giải tích & Tích phân"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Môn học</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Môn học" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Chưa chọn</SelectItem>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Khối lớp</Label>
                <Select value={gradeId} onValueChange={setGradeId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Khối lớp" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Chưa chọn</SelectItem>
                    {grades.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="duration">Thời lượng (phút)</Label>
                <Input
                  id="duration"
                  type="number"
                  min={1}
                  max={480}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value) || 45)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="desc">Mô tả</Label>
              <Textarea
                id="desc"
                placeholder="Các chủ đề và mục tiêu kiến thức của đề thi..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inst">Hướng dẫn mặc định</Label>
              <Textarea
                id="inst"
                placeholder="Hướng dẫn hiển thị cho học sinh trước khi bắt đầu làm bài..."
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tags">Thẻ ngân hàng câu hỏi (phân cách bằng dấu phẩy)</Label>
              <Input
                id="tags"
                placeholder="giai-tich, giua-ky, hoc-ky-1"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Tạo đề thi & Mở trình soạn câu hỏi
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
