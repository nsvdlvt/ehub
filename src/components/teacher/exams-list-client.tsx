"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/shared/search-input";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { formatDateTime } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface TeacherExamRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  default_duration_minutes: number;
  total_points: number;
  subject_id: string | null;
  subject_name: string | null;
  grade_name: string | null;
  question_count: number;
  updated_at: string;
}

export function ExamsListClient({
  exams,
  subjects,
}: {
  exams: TeacherExamRow[];
  subjects: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [deleteTarget, setDeleteTarget] = useState<TeacherExamRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exams.filter((e) => {
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (subjectFilter !== "all" && e.subject_id !== subjectFilter) return false;
      if (q) {
        return (
          e.title.toLowerCase().includes(q) ||
          (e.description ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [exams, search, statusFilter, subjectFilter]);

  const handleDuplicate = async (examId: string) => {
    setBusyId(examId);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/duplicate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể nhân bản đề thi");
        return;
      }
      toast.success("Đã nhân bản đề thi thành bản nháp mới");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/teacher/exams/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể xóa bản nháp");
        return;
      }
      toast.success("Đã xóa đề thi nháp");
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const statusLabels: Record<string, string> = {
    draft: "Bản nháp",
    published: "Đã xuất bản",
    archived: "Đã lưu trữ",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Đề thi & Ngân hàng đề</h1>
          <p className="text-sm text-muted-foreground">
            Tạo đề thi thủ công, nhập từ tài liệu hoặc nhân bản các mẫu đề có sẵn.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" asChild>
            <Link href="/teacher/exams/import">
              <FileUp className="h-4 w-4" />
              Nhập PDF / DOCX
            </Link>
          </Button>
          <Button asChild>
            <Link href="/teacher/exams/create">
              <FilePlus2 className="h-4 w-4" />
              Tạo đề thi
            </Link>
          </Button>
        </div>
      </div>

      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Tìm đề thi theo tên hoặc chủ đề..."
        />
        <div className="w-full sm:w-40">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Trạng thái" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả trạng thái</SelectItem>
              <SelectItem value="draft">Bản nháp</SelectItem>
              <SelectItem value="published">Đã xuất bản</SelectItem>
              <SelectItem value="archived">Đã lưu trữ</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-full sm:w-44">
          <Select value={subjectFilter} onValueChange={setSubjectFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Môn học" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả môn học</SelectItem>
              {subjects.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </FilterBar>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Không tìm thấy đề thi nào"
          description="Hãy tạo đề thi đầu tiên hoặc nhập câu hỏi từ tệp PDF hay Word."
          action={
            <Button asChild>
              <Link href="/teacher/exams/create">
                <FilePlus2 className="h-4 w-4" />
                Tạo đề thi
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((exam) => (
            <Card key={exam.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-2">{exam.title}</CardTitle>
                  <Badge
                    variant={
                      exam.status === "published"
                        ? "success"
                        : exam.status === "draft"
                          ? "warning"
                          : "secondary"
                    }
                    className="shrink-0"
                  >
                    {statusLabels[exam.status] ?? exam.status}
                  </Badge>
                </div>
                <CardDescription className="line-clamp-2">
                  {exam.description || "Chưa có mô tả."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2 text-xs">
                  {exam.subject_name ? (
                    <Badge variant="outline">{exam.subject_name}</Badge>
                  ) : null}
                  {exam.grade_name ? (
                    <Badge variant="outline">{exam.grade_name}</Badge>
                  ) : null}
                  <Badge variant="secondary">{exam.question_count} câu hỏi</Badge>
                  <Badge variant="secondary">{exam.total_points} điểm</Badge>
                  <Badge variant="secondary">{exam.default_duration_minutes} phút</Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Cập nhật {formatDateTime(exam.updated_at)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="default" size="sm" asChild className="flex-1">
                    <Link href={`/teacher/exams/${exam.id}/edit`}>
                      <Edit3 className="h-3.5 w-3.5" />
                      Chỉnh sửa
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/teacher/exams/${exam.id}/preview`}>
                      <Eye className="h-3.5 w-3.5" />
                      Xem trước
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild title="Thống kê đề thi">
                    <Link href={`/teacher/exams/${exam.id}/statistics`}>
                      <BarChart3 className="h-3.5 w-3.5" />
                      Thống kê
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => handleDuplicate(exam.id)}
                    disabled={busyId === exam.id}
                    title="Nhân bản đề thi"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  {exam.status === "draft" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setDeleteTarget(exam)}
                      title="Xóa bản nháp"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Xóa đề thi nháp?"
        description={`Thao tác này sẽ xóa vĩnh viễn "${deleteTarget?.title ?? ""}" cùng toàn bộ các câu hỏi nháp bên trong.`}
        confirmLabel="Xóa bản nháp"
        destructive
        loading={Boolean(busyId)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
