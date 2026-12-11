"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  Copy,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Trash2,
  UserCircle,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { formatDateTime } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface ManagedStudentRow {
  memberId: string;
  studentId: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  rollNumber: string | null;
  joinedAt: string;
  completedCount: number;
  totalAssigned: number;
  averagePct: number | null;
}

export function ClassStudentsClient({
  classId,
  className,
  classCode,
  initialAllowSelfJoin,
  students,
  otherClasses,
  invitations,
}: {
  classId: string;
  className: string;
  classCode: string;
  initialAllowSelfJoin: boolean;
  students: ManagedStudentRow[];
  otherClasses: Array<{ id: string; name: string; code: string }>;
  invitations: Array<{ id: string; code: string; uses_count: number; max_uses: number }>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [progressFilter, setProgressFilter] = useState("all");
  const [allowSelfJoin, setAllowSelfJoin] = useState(initialAllowSelfJoin);

  const [email, setEmail] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [adding, setAdding] = useState(false);

  const [creatingInvite, setCreatingInvite] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importing, setImporting] = useState(false);

  const [transferTarget, setTransferTarget] = useState<ManagedStudentRow | null>(null);
  const [targetClassId, setTargetClassId] = useState(otherClasses[0]?.id ?? "");
  const [transferring, setTransferring] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<ManagedStudentRow | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (progressFilter === "active" && s.completedCount === 0) return false;
      if (progressFilter === "inactive" && s.completedCount > 0) return false;
      if (q) {
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          (s.rollNumber ?? "").toLowerCase().includes(q) ||
          (s.studentCode ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, search, progressFilter]);

  const handleToggleSelfJoin = async (checked: boolean) => {
    setAllowSelfJoin(checked);
    const res = await fetch(`/api/teacher/classes/${classId}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowSelfJoin: checked }),
    });
    if (!res.ok) {
      setAllowSelfJoin(!checked);
      toast.error("Không thể cập nhật cài đặt tự tham gia");
      return;
    }
    toast.success(
      checked ? "Học sinh có thể tự tham gia bằng mã lớp" : "Đã tắt chế độ tự tham gia"
    );
  };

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

  const handleCsvFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  };

  const handleBulkImport = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.error("Vui lòng dán các dòng CSV/Excel hoặc tải lên tệp CSV trước.");
      return;
    }

    const entries = lines
      .filter((line, idx) => !(idx === 0 && line.toLowerCase().includes("email")))
      .map((line) => {
        const parts = line.split(/[,;\t]/).map((p) => p.trim());
        const first = parts[0] ?? "";
        const isEmail = first.includes("@");
        return {
          email: isEmail ? first : parts[1]?.includes("@") ? parts[1] : undefined,
          studentCode: !isEmail ? first : parts[1] && !parts[1].includes("@") ? parts[1] : undefined,
          rollNumber: parts[2] ?? (!isEmail && parts[1] && !parts[1].includes("@") ? parts[1] : undefined),
        };
      });

    setImporting(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bulk_import", students: entries }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Nhập danh sách thất bại");
        return;
      }
      toast.success(`Đã nhập ${json.added} học sinh`);
      if (Array.isArray(json.unmatched) && json.unmatched.length > 0) {
        toast.info(`${json.unmatched.length} dòng chưa khớp trong danh bạ trường.`);
      }
      setImportOpen(false);
      setCsvText("");
      router.refresh();
    } finally {
      setImporting(false);
    }
  };

  const handleTransfer = async () => {
    if (!transferTarget || !targetClassId) return;
    setTransferring(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "transfer_class",
          studentId: transferTarget.studentId,
          targetClassId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Chuyển lớp thất bại");
        return;
      }
      toast.success(`Đã chuyển lớp cho ${transferTarget.fullName}`);
      setTransferTarget(null);
      router.refresh();
    } finally {
      setTransferring(false);
    }
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    const res = await fetch(
      `/api/teacher/classes/${classId}/members?memberId=${encodeURIComponent(removeTarget.memberId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa học sinh");
      return;
    }
    toast.success("Đã xóa học sinh khỏi lớp");
    setRemoveTarget(null);
    router.refresh();
  };

  const columns: DataTableColumn<ManagedStudentRow>[] = [
    {
      key: "student",
      header: "Học sinh",
      render: (r) => (
        <div>
          <Link
            href={`/teacher/classes/${classCode}/students/${r.studentId}`}
            className="font-medium hover:text-primary hover:underline"
          >
            {r.fullName || "Học sinh"}
          </Link>
          <p className="text-xs text-muted-foreground">{r.email}</p>
        </div>
      ),
    },
    {
      key: "code",
      header: "Số BD / Mã học sinh",
      render: (r) => (
        <span className="font-mono text-xs text-muted-foreground">
          {r.rollNumber || r.studentCode || "—"}
        </span>
      ),
    },
    {
      key: "progress",
      header: "Tiến độ",
      render: (r) => {
        const pct =
          r.totalAssigned > 0
            ? Math.round((r.completedCount / r.totalAssigned) * 100)
            : 0;
        return (
          <div className="w-36 space-y-1">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>
                {r.completedCount}/{r.totalAssigned} bài
              </span>
              <span>{pct}%</span>
            </div>
            <Progress value={pct} className="h-1.5" />
          </div>
        );
      },
    },
    {
      key: "avg",
      header: "Điểm TB",
      render: (r) => (
        <Badge variant={r.averagePct === null ? "secondary" : "default"}>
          {r.averagePct === null ? "—" : `${r.averagePct}%`}
        </Badge>
      ),
    },
    {
      key: "joined",
      header: "Ngày tham gia",
      render: (r) => (
        <span className="text-xs text-muted-foreground">{formatDateTime(r.joinedAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/teacher/classes/${classCode}/students/${r.studentId}`}>
              <UserCircle className="h-3.5 w-3.5" />
              Hồ sơ
            </Link>
          </Button>
          {otherClasses.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Chuyển sang lớp khác"
              onClick={() => setTransferTarget(r)}
            >
              <ArrowRightLeft className="h-4 w-4" />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Xóa khỏi lớp"
            onClick={() => setRemoveTarget(r)}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={`/teacher/classes/${classCode}`}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại {className}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">
            Quản lý học sinh — {className}
          </h1>
          <p className="text-sm text-muted-foreground">
            Thêm học sinh, chia sẻ mã tham gia, nhập danh sách từ Excel/CSV và theo dõi tiến độ học tập.
          </p>
        </div>

        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <FileSpreadsheet className="h-4 w-4" />
          Nhập Excel / CSV
        </Button>
      </div>

      {/* Enrollment & Invite Cards */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Thêm học sinh trực tiếp</CardTitle>
            <CardDescription>
              Thêm học sinh trong trường vào lớp bằng địa chỉ email.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddStudent} className="flex flex-col gap-3 sm:flex-row">
              <Input
                type="email"
                placeholder="hocsinh@truong.edu.vn"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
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
              <CardTitle className="text-base">Mã lớp & Lời mời</CardTitle>
              <CardDescription>
                Mã tham gia lớp:{" "}
                <span className="font-mono font-semibold text-foreground">{classCode}</span>
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(classCode);
                  toast.success("Đã sao chép mã lớp");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Sao chép mã
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCreateInvite}
                disabled={creatingInvite}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Tạo lời mời
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="flex items-center justify-between rounded-xl border border-border p-3 text-xs cursor-pointer">
              <span>Cho phép học sinh trong trường tự tham gia bằng mã lớp</span>
              <Switch checked={allowSelfJoin} onCheckedChange={handleToggleSelfJoin} />
            </label>
            {invitations.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {invitations.map((inv) => (
                  <Badge key={inv.id} variant="secondary" className="font-mono gap-1.5">
                    {inv.code} ({inv.uses_count}/{inv.max_uses})
                  </Badge>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Tìm theo tên, email, số báo danh hoặc mã học sinh..."
        />
        <div className="w-full sm:w-44">
          <Select value={progressFilter} onValueChange={setProgressFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả học sinh ({students.length})</SelectItem>
              <SelectItem value="active">Đã có bài nộp</SelectItem>
              <SelectItem value="inactive">Chưa có bài nộp</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </FilterBar>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(r) => r.memberId}
        emptyState={
          <EmptyState
            icon={Users}
            title="Không tìm thấy học sinh phù hợp"
            description="Thêm học sinh theo email, nhập từ CSV/Excel hoặc chia sẻ mã lớp."
          />
        }
      />

      {/* Bulk Import Modal */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nhập danh sách học sinh từ Excel / CSV</DialogTitle>
            <DialogDescription>
              Tải lên tệp CSV xuất từ Excel hoặc dán trực tiếp các dòng (định dạng: email, mã_học_sinh, số_báo_danh).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Tải lên tệp CSV</Label>
              <Input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => handleCsvFileUpload(e.target.files?.[0])}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Hoặc dán dữ liệu</Label>
              <Textarea
                rows={6}
                placeholder={"student1@school.edu,STU001,01\nstudent2@school.edu,STU002,02"}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              Hủy
            </Button>
            <Button onClick={handleBulkImport} disabled={importing}>
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Nhập danh sách
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transfer Modal */}
      <Dialog open={Boolean(transferTarget)} onOpenChange={(o) => !o && setTransferTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chuyển học sinh sang lớp khác</DialogTitle>
            <DialogDescription>
              Chuyển {transferTarget?.fullName} từ lớp {className} sang một lớp khác bạn đang quản lý.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Lớp đích</Label>
            <Select value={targetClassId} onValueChange={setTargetClassId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {otherClasses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferTarget(null)}>
              Hủy
            </Button>
            <Button onClick={handleTransfer} disabled={transferring || !targetClassId}>
              {transferring ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Xác nhận chuyển lớp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(o) => !o && setRemoveTarget(null)}
        title="Xóa học sinh khỏi lớp?"
        description={`Xóa ${removeTarget?.fullName ?? "học sinh này"} khỏi lớp ${className}? Lịch sử bài làm trước đây vẫn được giữ nguyên.`}
        confirmLabel="Xóa"
        destructive
        onConfirm={handleRemove}
      />
    </div>
  );
}
