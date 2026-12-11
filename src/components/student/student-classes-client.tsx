"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, KeyRound, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/search-input";
import { toast } from "sonner";

export interface StudentClassCard {
  id: string;
  name: string;
  code: string;
  room: string | null;
  schoolYearName: string;
  gradeName: string | null;
  teacherNames: string[];
  subjectNames: string[];
  assignedCount: number;
  completedCount: number;
}

export function StudentClassesClient({
  classes,
}: {
  classes: StudentClassCard[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [joinOpen, setJoinOpen] = useState(false);
  const [classCode, setClassCode] = useState("");
  const [joining, setJoining] = useState(false);

  const filtered = classes.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.teacherNames.some((t) => t.toLowerCase().includes(q)) ||
      c.subjectNames.some((s) => s.toLowerCase().includes(q))
    );
  });

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classCode.trim()) return;
    setJoining(true);
    try {
      const res = await fetch("/api/student/classes/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classCode: classCode.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tham gia lớp học");
        return;
      }
      toast.success(`Đã tham gia lớp ${json.joined.class_name}!`);
      setClassCode("");
      setJoinOpen(false);
      router.refresh();
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Lớp học của tôi</h1>
          <p className="text-sm text-muted-foreground">
            Xem các lớp đang theo học, giáo viên, bài thi, thông báo và tiến độ học tập.
          </p>
        </div>

        <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
          <DialogTrigger asChild>
            <Button>
              <KeyRound className="h-4 w-4" />
              Tham gia lớp bằng mã
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Tham gia lớp học</DialogTitle>
              <DialogDescription>
                Nhập mã lớp do giáo viên chia sẻ (ví dụ: 12A1-2627).
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleJoinClass} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="join-cls-code">Mã lớp</Label>
                <Input
                  id="join-cls-code"
                  placeholder="12A1-2627"
                  className="uppercase font-mono"
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value)}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setJoinOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={joining}>
                  {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Tham gia lớp
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Tìm lớp theo tên, mã lớp, môn học hoặc giáo viên..."
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Chưa tham gia lớp học nào"
          description="Hãy nhập mã lớp từ giáo viên để tham gia hoặc nhờ giáo viên thêm bạn vào lớp."
          action={
            <Button onClick={() => setJoinOpen(true)}>
              <KeyRound className="h-4 w-4" />
              Tham gia lớp bằng mã
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((cls) => {
            const progressPct =
              cls.assignedCount > 0
                ? Math.round((cls.completedCount / cls.assignedCount) * 100)
                : 0;
            return (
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
                    <Badge variant="secondary">{cls.schoolYearName}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {cls.gradeName ? <Badge variant="outline">{cls.gradeName}</Badge> : null}
                    {cls.subjectNames.map((s) => (
                      <Badge key={s} variant="accent">
                        {s}
                      </Badge>
                    ))}
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Giáo viên:{" "}
                    <span className="font-medium text-foreground">
                      {cls.teacherNames.length > 0
                        ? cls.teacherNames.join(", ")
                        : "Giáo viên phụ trách"}
                    </span>
                  </p>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" />
                        Đã hoàn thành {cls.completedCount} / {cls.assignedCount} bài
                      </span>
                      <span className="font-medium">{progressPct}%</span>
                    </div>
                    <Progress value={progressPct} className="h-2" />
                  </div>

                  <Button variant="outline" className="w-full" asChild>
                    <Link href={`/student/classes/${cls.code}`}>
                      Vào lớp học
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
