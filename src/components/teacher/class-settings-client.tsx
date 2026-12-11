"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, Save } from "lucide-react";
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
import { toast } from "sonner";

export function ClassSettingsClient({
  classMeta,
  schoolYears,
  grades,
}: {
  classMeta: {
    id: string;
    name: string;
    code: string;
    room: string | null;
    description: string | null;
    allowSelfJoin: boolean;
    isArchived: boolean;
    schoolYearId: string;
    gradeId: string | null;
  };
  schoolYears: Array<{ id: string; name: string }>;
  grades: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [name, setName] = useState(classMeta.name);
  const [code, setCode] = useState(classMeta.code);
  const [room, setRoom] = useState(classMeta.room ?? "");
  const [description, setDescription] = useState(classMeta.description ?? "");
  const [schoolYearId, setSchoolYearId] = useState(classMeta.schoolYearId);
  const [gradeId, setGradeId] = useState(classMeta.gradeId ?? "none");
  const [allowSelfJoin, setAllowSelfJoin] = useState(classMeta.allowSelfJoin);
  const [isArchived, setIsArchived] = useState(classMeta.isArchived);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classMeta.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim(),
          room: room.trim() || null,
          description: description.trim() || null,
          schoolYearId,
          gradeId: gradeId === "none" ? null : gradeId,
          allowSelfJoin,
          isArchived,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu cài đặt lớp học");
        return;
      }
      toast.success("Đã cập nhật cài đặt lớp học");
      if (json.class?.code && json.class.code !== classMeta.code) {
        router.replace(`/teacher/classes/${json.class.code}/settings`);
      }
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const copyCode = async () => {
    await navigator.clipboard.writeText(code);
    toast.success("Đã sao chép mã lớp");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cài đặt lớp học</h1>
        <p className="text-sm text-muted-foreground">
          Chỉnh sửa thông tin hiển thị, mã tham gia lớp và trạng thái hoạt động của lớp {classMeta.name}.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Thông tin cơ bản</CardTitle>
            <CardDescription>
              Thông tin này hiển thị ở thanh bên lớp học và trang tổng quan học sinh.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="set-name">Tên lớp</Label>
                <Input
                  id="set-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-code">Mã lớp</Label>
                <div className="flex gap-2">
                  <Input
                    id="set-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="uppercase font-mono"
                    required
                  />
                  <Button type="button" variant="outline" size="icon" onClick={copyCode} title="Sao chép mã lớp">
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Năm học</Label>
                <Select value={schoolYearId} onValueChange={setSchoolYearId}>
                  <SelectTrigger>
                    <SelectValue />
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
                    <SelectValue />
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
                <Label htmlFor="set-room">Phòng học</Label>
                <Input
                  id="set-room"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Phòng A204"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="set-desc">Mô tả lớp học</Label>
              <Textarea
                id="set-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Thông tin môn học, mục tiêu hoặc lịch học..."
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Quyền tham gia &amp; Lưu trữ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="flex items-center justify-between rounded-xl border border-border p-3.5 text-sm cursor-pointer">
              <div>
                <p className="font-medium">Cho phép học sinh tự tham gia bằng mã lớp</p>
                <p className="text-xs text-muted-foreground">
                  Học sinh trong trường có thể nhập mã {code} để vào lớp ngay.
                </p>
              </div>
              <Switch checked={allowSelfJoin} onCheckedChange={setAllowSelfJoin} />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-border p-3.5 text-sm cursor-pointer">
              <div>
                <p className="font-medium">Lưu trữ lớp học</p>
                <p className="text-xs text-muted-foreground">
                  Ẩn lớp khỏi danh sách đang hoạt động khi kết thúc năm học hoặc học kỳ.
                </p>
              </div>
              <Switch checked={isArchived} onCheckedChange={setIsArchived} />
            </label>
          </CardContent>
        </Card>

        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Lưu cài đặt lớp
        </Button>
      </form>
    </div>
  );
}
