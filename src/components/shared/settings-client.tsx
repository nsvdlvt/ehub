"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Bell,
  Camera,
  Globe,
  KeyRound,
  Loader2,
  Moon,
  Save,
  Shield,
  Sun,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils/cn";
import type { UserPreferences } from "@/types/database";
import { toast } from "sonner";

export function SettingsClient({
  role,
  userId,
  email,
  schoolName,
  initialProfile,
}: {
  role: "teacher" | "student";
  userId: string;
  email: string;
  schoolName: string;
  initialProfile: {
    fullName: string;
    avatarUrl: string | null;
    phone: string;
    bio: string;
    teacherCode: string;
    studentCode: string;
    preferences: UserPreferences;
  };
}) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(initialProfile.fullName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialProfile.avatarUrl);
  const [phone, setPhone] = useState(initialProfile.phone);
  const [bio, setBio] = useState(initialProfile.bio);
  const [teacherCode, setTeacherCode] = useState(initialProfile.teacherCode);
  const [department, setDepartment] = useState(
    initialProfile.preferences.teaching?.department ?? ""
  );
  const [officeHours, setOfficeHours] = useState(
    initialProfile.preferences.teaching?.office_hours ?? ""
  );
  const [specialtySubjects, setSpecialtySubjects] = useState(
    (initialProfile.preferences.teaching?.specialty_subjects ?? []).join(", ")
  );

  const [language, setLanguage] = useState<"en" | "vi">(
    initialProfile.preferences.language ?? "vi"
  );
  const [notifAssignments, setNotifAssignments] = useState(
    initialProfile.preferences.notifications?.email_assignments ?? true
  );
  const [notifGrades, setNotifGrades] = useState(
    initialProfile.preferences.notifications?.email_grades ?? true
  );
  const [notifReminders, setNotifReminders] = useState(
    initialProfile.preferences.notifications?.in_app_reminders ?? true
  );

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [passwordCode, setPasswordCode] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const ext = file.name.split(".").pop() ?? "png";
      const path = `${userId}/avatar-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true });

      if (uploadErr) {
        toast.error(uploadErr.message);
        return;
      }

      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: pub.publicUrl }),
      });
      if (!res.ok) {
        toast.error("Không thể lưu ảnh đại diện");
        return;
      }
      setAvatarUrl(pub.publicUrl);
      toast.success("Đã cập nhật ảnh đại diện");
      router.refresh();
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error("Họ và tên phải có ít nhất 2 ký tự");
      return;
    }

    setSavingProfile(true);
    try {
      const preferences: UserPreferences = {
        language,
        notifications: {
          email_assignments: notifAssignments,
          email_grades: notifGrades,
          in_app_reminders: notifReminders,
        },
        ...(role === "teacher"
          ? {
              teaching: {
                department: department.trim(),
                office_hours: officeHours.trim(),
                specialty_subjects: specialtySubjects
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              },
            }
          : {}),
      };

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          bio,
          ...(role === "teacher" ? { teacherCode } : {}),
          preferences,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể cập nhật cài đặt");
        return;
      }
      toast.success("Đã lưu cài đặt");
      router.refresh();
    } finally {
      setSavingProfile(false);
    }
  };

  const sendPasswordCode = async (supabase: ReturnType<typeof createSupabaseBrowserClient>) => {
    const { error } = await supabase.auth.reauthenticate();
    if (error) {
      toast.error(error.message);
      return;
    }
    setPasswordCode("");
    toast.success("Đã gửi mã xác thực bảo mật tới email của bạn.");
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Mật khẩu phải có ít nhất 8 ký tự");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Mật khẩu xác nhận không khớp");
      return;
    }
    setSavingPassword(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        nonce: passwordCode ?? undefined,
      });
      if (error?.code === "reauthentication_needed" && passwordCode === null) {
        await sendPasswordCode(supabase);
        return;
      }
      if (error) {
        toast.error(error.message);
        return;
      }
      setNewPassword("");
      setPasswordCode(null);
      setConfirmPassword("");
      toast.success("Đã cập nhật mật khẩu thành công");
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {role === "teacher" ? "Cài đặt Giáo viên" : "Cài đặt Học sinh"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Quản lý hồ sơ, giao diện, tùy chọn thông báo và bảo mật tài khoản.
        </p>
      </div>

      {/* Avatar & Personal Info */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4" />
              Thông tin cá nhân & Ảnh đại diện
            </CardTitle>
            <CardDescription>Đơn vị trường học: {schoolName}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-4">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="h-16 w-16 rounded-2xl border border-border object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-lg font-bold text-primary-foreground">
                  {getInitials(fullName || email)}
                </div>
              )}

              <div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-secondary">
                  {uploadingAvatar ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  {uploadingAvatar ? "Đang tải lên..." : "Đổi ảnh đại diện"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingAvatar}
                    onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                  />
                </label>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  PNG, JPG, WebP tối đa 5MB
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Họ và tên</Label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input value={email} disabled />
              </div>
              <div className="space-y-1.5">
                <Label>Số điện thoại</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+84 ..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>{role === "teacher" ? "Mã giáo viên" : "Mã học sinh"}</Label>
                <Input
                  value={role === "teacher" ? teacherCode : initialProfile.studentCode}
                  onChange={(e) => role === "teacher" && setTeacherCode(e.target.value)}
                  disabled={role === "student"}
                  placeholder={role === "teacher" ? "GV-001" : "Do nhà trường quản lý"}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Giới thiệu / Ghi chú</Label>
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Giới thiệu ngắn về bản thân..."
              />
            </div>
          </CardContent>
        </Card>

        {role === "teacher" ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Thông tin giảng dạy</CardTitle>
              <CardDescription>
                Tổ bộ môn, các môn phụ trách và khung giờ tư vấn học sinh.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Tổ / Bộ môn</Label>
                <Input
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="VD: Toán - Tin học"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Giờ tiếp học sinh</Label>
                <Input
                  value={officeHours}
                  onChange={(e) => setOfficeHours(e.target.value)}
                  placeholder="VD: Thứ 3 & Thứ 5, 15:00 - 17:00"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Môn giảng dạy (phân tách bằng dấu phẩy)</Label>
                <Input
                  value={specialtySubjects}
                  onChange={(e) => setSpecialtySubjects(e.target.value)}
                  placeholder="Giải tích, Đại số tuyến tính, Vật lý"
                />
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Notifications, Theme & Language */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4" />
              Thông báo, Giao diện & Ngôn ngữ
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
              <span>Nhắc nhở hạn nộp bài tập & lịch thi</span>
              <Switch checked={notifReminders} onCheckedChange={setNotifReminders} />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
              <span>Thông báo khi có bài tập mới</span>
              <Switch checked={notifAssignments} onCheckedChange={setNotifAssignments} />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
              <span>Thông báo điểm số & nhận xét</span>
              <Switch checked={notifGrades} onCheckedChange={setNotifGrades} />
            </label>

            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5">
                  {theme === "dark" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                  Giao diện hiển thị
                </Label>
                <Select value={theme ?? "system"} onValueChange={setTheme}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Chế độ sáng</SelectItem>
                    <SelectItem value="dark">Chế độ tối</SelectItem>
                    <SelectItem value="system">Theo hệ thống</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5" />
                  Ngôn ngữ ưu tiên
                </Label>
                <Select
                  value={language}
                  onValueChange={(v) => setLanguage(v as "en" | "vi")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vi">Tiếng Việt</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Lưu tùy chọn
            </Button>
          </CardContent>
        </Card>
      </form>

      {/* Password & Security */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" />
            Đổi mật khẩu & Bảo mật tài khoản
          </CardTitle>
          <CardDescription>
            Cập nhật mật khẩu đăng nhập cho {email}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Mật khẩu mới</Label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Xác nhận mật khẩu</Label>
                <Input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  required
                />
              </div>
            </div>
            {passwordCode !== null ? (
              <div className="space-y-1.5">
                <Label htmlFor="password-code">Mã xác thực bảo mật</Label>
                <Input
                  id="password-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6,10}"
                  maxLength={10}
                  value={passwordCode}
                  onChange={(event) => setPasswordCode(event.target.value.replace(/\D/g, ""))}
                  required
                />
                <Button type="button" variant="ghost" disabled={savingPassword} onClick={async () => {
                  setSavingPassword(true);
                  try {
                    await sendPasswordCode(createSupabaseBrowserClient());
                  } finally {
                    setSavingPassword(false);
                  }
                }}>
                  Gửi lại mã
                </Button>
              </div>
            ) : null}
            <div className="flex items-center justify-between">
              <Badge variant="outline" className="gap-1.5">
                <Shield className="h-3 w-3 text-accent" />
                Tách biệt dữ liệu theo trường đang bật
              </Badge>
              <Button type="submit" variant="outline" disabled={savingPassword}>
                {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Cập nhật mật khẩu
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
