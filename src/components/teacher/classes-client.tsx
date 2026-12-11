"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Plus, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { generateShortClassCode } from "@/lib/classes/code";
import { toast } from "sonner";

export interface TeacherClassItem {
  id: string;
  name: string;
  code: string;
  room: string | null;
  description: string | null;
  school_year_id: string;
  school_year_name: string;
  grade_id: string | null;
  grade_name: string | null;
  student_count: number;
}

interface LookupOption {
  id: string;
  name: string;
}

export function ClassesClient({
  classes,
  schoolYears,
  grades,
  subjects,
}: {
  classes: TeacherClassItem[];
  schoolYears: Array<LookupOption & { is_current?: boolean }>;
  grades: LookupOption[];
  subjects: LookupOption[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);

  const defaultYear =
    schoolYears.find((y) => y.is_current)?.id ?? schoolYears[0]?.id ?? "";
  const [name, setName] = useState("");
  const [code, setCode] = useState(() => generateShortClassCode(5));
  const [schoolYearId, setSchoolYearId] = useState(defaultYear);
  const [gradeId, setGradeId] = useState<string>("none");
  const [subjectId, setSubjectId] = useState<string>("none");
  const [room, setRoom] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter((c) => {
      if (yearFilter !== "all" && c.school_year_id !== yearFilter) return false;
      if (gradeFilter !== "all" && c.grade_id !== gradeFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          (c.room ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [classes, search, yearFilter, gradeFilter]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolYearId) {
      toast.error("Vui lòng chọn năm học.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/teacher/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code,
          schoolYearId,
          gradeId: gradeId === "none" ? null : gradeId,
          subjectId: subjectId === "none" ? null : subjectId,
          room,
          description,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo lớp học");
        return;
      }
      toast.success(`Đã tạo lớp học (${json.class?.code ?? code})`);
      setDialogOpen(false);
      setName("");
      setCode(generateShortClassCode(5));
      setRoom("");
      setDescription("");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Lớp học</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý các lớp học được phân công, danh sách học sinh và các nhóm thi.
          </p>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4" />
              Tạo lớp học
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Tạo lớp học mới</DialogTitle>
              <DialogDescription>
                Thêm lớp học mới theo năm học và cơ cấu khối lớp của trường bạn.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateClass} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cls-name">Tên lớp</Label>
                  <Input
                    id="cls-name"
                    placeholder="12A1 - STEM"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cls-code">ID lớp (mã lớp)</Label>
                  <div className="flex gap-1.5">
                    <Input
                      id="cls-code"
                      placeholder="IFECW"
                      className="uppercase font-mono tracking-wider"
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase())}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setCode(generateShortClassCode(5))}
                      title="Tạo ID ngẫu nhiên mới"
                      aria-label="Tạo ID lớp ngẫu nhiên mới"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Năm học</Label>
                  <Select value={schoolYearId} onValueChange={setSchoolYearId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Chọn năm học" />
                    </SelectTrigger>
                    <SelectContent>
                      {schoolYears.map((y) => (
                        <SelectItem key={y.id} value={y.id}>
                          {y.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Khối lớp</Label>
                  <Select value={gradeId} onValueChange={setGradeId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Chọn khối (tùy chọn)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Không chọn khối cụ thể</SelectItem>
                      {grades.map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Môn học chính</Label>
                  <Select value={subjectId} onValueChange={setSubjectId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Chọn môn (tùy chọn)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Tổng hợp / Chủ nhiệm</SelectItem>
                      {subjects.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cls-room">Phòng học</Label>
                  <Input
                    id="cls-room"
                    placeholder="Phòng B-301"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cls-desc">Mô tả</Label>
                <Textarea
                  id="cls-desc"
                  placeholder="Ghi chú thêm về lớp học này..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Tạo lớp học
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Tìm lớp theo tên, mã lớp hoặc phòng học..."
        />
        <div className="w-full sm:w-44">
          <Select value={yearFilter} onValueChange={setYearFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Năm học" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả năm học</SelectItem>
              {schoolYears.map((y) => (
                <SelectItem key={y.id} value={y.id}>
                  {y.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full sm:w-44">
          <Select value={gradeFilter} onValueChange={setGradeFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Khối lớp" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả khối lớp</SelectItem>
              {grades.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </FilterBar>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Không tìm thấy lớp học phù hợp"
          description="Tạo lớp học mới hoặc điều chỉnh bộ lọc khối lớp và năm học."
          action={
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Tạo lớp học
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((cls) => (
            <Card key={cls.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{cls.name}</CardTitle>
                    <CardDescription className="mt-1">
                      Mã lớp: <span className="font-mono">{cls.code}</span>
                      {cls.room ? ` • ${cls.room}` : ""}
                    </CardDescription>
                  </div>
                  <Badge variant="secondary">{cls.school_year_name}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {cls.grade_name ? <Badge variant="outline">{cls.grade_name}</Badge> : null}
                  <Badge variant="accent">{cls.student_count} học sinh</Badge>
                </div>
                {cls.description ? (
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {cls.description}
                  </p>
                ) : null}
                <Button variant="outline" className="w-full" asChild>
                  <Link href={`/teacher/classes/${cls.code}`}>
                    Mở không gian lớp
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
