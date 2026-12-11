"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AppRole } from "@/types/database";
import { toast } from "sonner";

const ROLE_LABELS: Record<AppRole, string> = {
  teacher: "Giáo viên",
  student: "Học sinh",
  school_admin: "Quản trị trường",
  super_admin: "Quản trị hệ thống",
};

export function ProfileFormClient({
  userId,
  email,
  schoolName,
  roles,
  initialProfile,
}: {
  userId: string;
  email: string;
  schoolName: string;
  roles: AppRole[];
  initialProfile: {
    full_name: string;
    phone: string;
    bio: string;
    student_code: string;
    teacher_code: string;
  };
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialProfile.full_name);
  const [phone, setPhone] = useState(initialProfile.phone);
  const [bio, setBio] = useState(initialProfile.bio);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error("Họ và tên phải có ít nhất 2 ký tự.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          bio: bio.trim() || null,
        })
        .eq("id", userId);

      if (error) {
        toast.error(error.message);
      } else {
        toast.success("Đã cập nhật hồ sơ");
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Thông tin cá nhân</CardTitle>
        <CardDescription>
          Trường học và vai trò tài khoản được quản lý theo chính sách phân quyền của nhà trường.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Trường học</Label>
              <Input value={schoolName} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Vai trò</Label>
              <div className="flex h-10 items-center gap-2 rounded-xl border border-border bg-muted/40 px-3">
                {roles.map((role) => (
                  <Badge key={role} variant="default">
                    {ROLE_LABELS[role] ?? role}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" value={email} disabled />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fullName">Họ và tên</Label>
              <Input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">Số điện thoại</Label>
              <Input
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912 345 678"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bio">Giới thiệu / Ghi chú</Label>
            <Textarea
              id="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Môn giảng dạy, sở thích hoặc thông tin liên hệ..."
            />
          </div>

          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu thay đổi
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
