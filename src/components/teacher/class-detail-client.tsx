"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Copy, FileText, KeyRound, Loader2, Megaphone, Pin, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchInput } from "@/components/shared/search-input";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface ClassStudentRow {
  memberId: string;
  studentId: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  rollNumber: string | null;
  joinedAt: string;
}

export interface ClassAssignmentHistoryRow {
  id: string;
  title: string;
  examTitle: string;
  status: string;
  durationMinutes: number;
  dueAt: string | null;
  submissionsCount: number;
}

export function ClassDetailClient({
  classId,
  className,
  classCode,
  schoolYearName,
  gradeName,
  room,
  students,
  invitations,
  assignmentsHistory,
  announcements = [],
  materials = [],
}: {
  classId: string;
  className: string;
  classCode: string;
  schoolYearName: string;
  gradeName: string | null;
  room: string | null;
  students: ClassStudentRow[];
  invitations: Array<{ id: string; code: string; uses_count: number; max_uses: number }>;
  assignmentsHistory: ClassAssignmentHistoryRow[];
  announcements?: Array<{ id: string; title: string; content: string; is_pinned: boolean; created_at: string }>;
  materials?: Array<{ id: string; title: string; description: string | null; material_type: string; file_name: string | null; external_url: string | null; created_at: string }>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [email, setEmail] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [adding, setAdding] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);

  const [annTitle, setAnnTitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [postingAnn, setPostingAnn] = useState(false);

  const [matTitle, setMatTitle] = useState("");
  const [matUrl, setMatUrl] = useState("");
  const [matFile, setMatFile] = useState<File | null>(null);
  const [uploadingMat, setUploadingMat] = useState(false);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.rollNumber ?? "").toLowerCase().includes(q)
    );
  }, [students, search]);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setAdding(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_by_email",
          email: email.trim(),
          rollNumber: rollNumber.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể thêm học sinh");
        return;
      }
      toast.success("Đã thêm học sinh vào lớp");
      setEmail("");
      setRollNumber("");
      router.refresh();
    } finally {
      setAdding(false);
    }
  };

  const handleCreateInvite = async () => {
    setCreatingInvite(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_invite" }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo mã mời");
        return;
      }
      toast.success(`Đã tạo mã mời: ${json.invitation.code}`);
      router.refresh();
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classId}/members?memberId=${encodeURIComponent(memberId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa học sinh");
      return;
    }
    toast.success("Đã xóa học sinh khỏi lớp");
    router.refresh();
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim()) return;
    setPostingAnn(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classId}/announcements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: annTitle.trim(), content: annContent.trim(), isPinned: false }),
      });
      if (!res.ok) {
        const j = await res.json();
        toast.error(j.error ?? "Không thể đăng thông báo");
        return;
      }
      toast.success("Đã đăng thông báo & thông báo tới học sinh!");
      setAnnTitle("");
      setAnnContent("");
      router.refresh();
    } finally {
      setPostingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (announcementId: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classId}/announcements?announcementId=${encodeURIComponent(announcementId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa thông báo");
      return;
    }
    toast.success("Đã xóa thông báo");
    router.refresh();
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matTitle.trim() || (!matFile && !matUrl.trim())) {
      toast.error("Vui lòng nhập tiêu đề và chọn tệp hoặc đường dẫn liên kết.");
      return;
    }
    setUploadingMat(true);
    try {
      let res: Response;
      if (matFile) {
        const fd = new FormData();
        fd.append("title", matTitle.trim());
        fd.append("file", matFile);
        res = await fetch(`/api/teacher/classes/${classId}/materials`, { method: "POST", body: fd });
      } else {
        res = await fetch(`/api/teacher/classes/${classId}/materials`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: matTitle.trim(), externalUrl: matUrl.trim() }),
        });
      }
      if (!res.ok) {
        const j = await res.json();
        toast.error(j.error ?? "Không thể chia sẻ tài liệu");
        return;
      }
      toast.success("Đã chia sẻ tài liệu học tập với lớp!");
      setMatTitle("");
      setMatUrl("");
      setMatFile(null);
      router.refresh();
    } finally {
      setUploadingMat(false);
    }
  };

  const handleDeleteMaterial = async (materialId: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classId}/materials?materialId=${encodeURIComponent(materialId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa tài liệu");
      return;
    }
    toast.success("Đã xóa tài liệu");
    router.refresh();
  };

  const assignmentStatusLabels: Record<string, string> = {
    published: "Đã giao",
    closed: "Đã đóng",
    draft: "Bản nháp",
    archived: "Đã lưu trữ",
  };

  const columns: DataTableColumn<ClassStudentRow>[] = [
    {
      key: "name",
      header: "Học sinh",
      render: (row) => (
        <div>
          <p className="font-medium">{row.fullName || "Học sinh chưa đặt tên"}</p>
          <p className="text-xs text-muted-foreground">{row.email}</p>
        </div>
      ),
    },
    {
      key: "roll",
      header: "Số báo danh / Mã HS",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.rollNumber || row.studentCode || "—"}
        </span>
      ),
    },
    {
      key: "joined",
      header: "Ngày tham gia",
      render: (row) => (
        <span className="text-xs text-muted-foreground">{formatDateTime(row.joinedAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => handleRemoveMember(row.memberId)}
          aria-label="Xóa học sinh"
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/teacher/classes"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách lớp
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{className}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-mono">
              {classCode}
            </Badge>
            <Badge variant="secondary">{schoolYearName}</Badge>
            {gradeName ? <Badge variant="secondary">{gradeName}</Badge> : null}
            {room ? <span>• {room}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/teacher/classes/${classId}/students`}>
              <Users className="h-4 w-4" />
              Quản lý học sinh
            </Link>
          </Button>
          <Button asChild>
            <Link href={`/teacher/assignments/create?classId=${classId}`}>
              Giao đề thi cho lớp
            </Link>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="students">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="students">Học sinh ({students.length})</TabsTrigger>
          <TabsTrigger value="announcements">Thông báo ({announcements.length})</TabsTrigger>
          <TabsTrigger value="materials">Tài liệu ({materials.length})</TabsTrigger>
          <TabsTrigger value="history">
            Lịch sử kiểm tra ({assignmentsHistory.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="students" className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Thêm học sinh bằng email</CardTitle>
                <CardDescription>
                  Thêm học sinh đã tham gia trường vào lớp {className}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddStudent} className="flex flex-col gap-3 sm:flex-row">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="stu-email" className="sr-only">
                      Email học sinh
                    </Label>
                    <Input
                      id="stu-email"
                      type="email"
                      placeholder="hocsinh@truong.edu.vn"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    placeholder="Số BD"
                    className="sm:w-28"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                  />
                  <Button type="submit" disabled={adding}>
                    {adding ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
                    Thêm
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Mã mời tham gia lớp</CardTitle>
                  <CardDescription>
                    Học sinh đăng ký bằng các mã này sẽ tự động vào lớp {className}.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCreateInvite}
                  disabled={creatingInvite}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Tạo mã mới
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {invitations.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Chưa có mã mời riêng nào đang hoạt động cho lớp này.
                  </p>
                ) : (
                  invitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs"
                    >
                      <span className="font-mono font-semibold">{inv.code}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">
                          Đã dùng {inv.uses_count}/{inv.max_uses}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => {
                            navigator.clipboard.writeText(inv.code);
                            toast.success("Đã sao chép mã mời");
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Tìm học sinh theo tên, email hoặc số báo danh..."
          />

          <DataTable
            data={filteredStudents}
            columns={columns}
            keyExtractor={(row) => row.memberId}
            emptyState={
              <EmptyState
                icon={Users}
                title="Chưa có học sinh nào trong lớp"
                description="Thêm học sinh theo email hoặc chia sẻ mã mời tham gia lớp."
              />
            }
          />
        </TabsContent>

        <TabsContent value="announcements" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Đăng thông báo lớp</CardTitle>
              <CardDescription>Gửi thông báo tới tất cả học sinh đang hoạt động trong {className}.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePostAnnouncement} className="space-y-3">
                <Input
                  placeholder="Tiêu đề thông báo..."
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  required
                />
                <Textarea
                  placeholder="Nhập nội dung gửi học sinh..."
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  required
                />
                <Button type="submit" disabled={postingAnn}>
                  {postingAnn ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
                  Đăng thông báo
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {announcements.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="Chưa có thông báo nào"
                description="Chia sẻ cập nhật, nhắc lịch thi hoặc ghi chú lớp học ở phía trên."
              />
            ) : (
              announcements.map((a) => (
                <Card key={a.id}>
                  <CardContent className="flex items-start justify-between gap-3 p-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {a.is_pinned ? <Pin className="h-3.5 w-3.5 text-primary" /> : null}
                        <p className="font-semibold">{a.title}</p>
                      </div>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{a.content}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(a.created_at)}</p>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => handleDeleteAnnouncement(a.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="materials" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Chia sẻ tài liệu học tập</CardTitle>
              <CardDescription>Tải lên tài liệu hoặc đính kèm liên kết học liệu cho học sinh.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUploadMaterial} className="space-y-3">
                <Input
                  placeholder="Tên tài liệu (vd: Bài giảng Chương 2)"
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  required
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    type="file"
                    onChange={(e) => setMatFile(e.target.files?.[0] ?? null)}
                  />
                  <Input
                    type="url"
                    placeholder="Hoặc dán đường dẫn ngoài (https://...)"
                    value={matUrl}
                    onChange={(e) => setMatUrl(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={uploadingMat}>
                  {uploadingMat ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Chia sẻ tài liệu
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {materials.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="Chưa có tài liệu nào được chia sẻ"
                description="Tải lên tệp PDF, slide bài giảng hoặc gắn liên kết cho học sinh."
              />
            ) : (
              materials.map((m) => (
                <Card key={m.id}>
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <p className="font-semibold">{m.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.material_type === "file" ? m.file_name : m.external_url} • {formatDateTime(m.created_at)}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => handleDeleteMaterial(m.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="history">
          {assignmentsHistory.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Chưa có lịch sử kiểm tra"
              description="Các bài giao dành cho lớp học này sẽ hiển thị tại đây."
            />
          ) : (
            <div className="grid gap-3">
              {assignmentsHistory.map((item) => (
                <Card key={item.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div>
                      <p className="font-semibold">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        Đề thi: {item.examTitle} • {item.durationMinutes} phút • Hạn nộp{" "}
                        {formatDateTime(item.dueAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Badge variant="secondary">{item.submissionsCount} lượt nộp</Badge>
                      <Badge variant="outline">
                        {assignmentStatusLabels[item.status] ?? item.status}
                      </Badge>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/teacher/results/${item.id}`}>Kết quả</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
