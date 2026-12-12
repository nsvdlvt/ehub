"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { OtpCodeForm } from "@/components/auth/otp-code-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const purposes = [
  { type: "email", label: "Xác minh tài khoản hoặc đăng nhập" },
  { type: "invite", label: "Chấp nhận lời mời" },
  { type: "email_change", label: "Xác nhận đổi địa chỉ email" },
] as const;

export default function ConfirmEmailPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [purpose, setPurpose] = useState<string>(purposes[0].type);
  const [enteringCode, setEnteringCode] = useState(false);

  function openCodeForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmail(email.trim());
    setEnteringCode(true);
  }

  async function verifyCode(token: string) {
    const selected = purposes.find(({ type }) => type === purpose);
    if (!selected) return "Vui lòng chọn loại mã xác nhận.";

    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: selected.type });
    if (error) return error.message;

    if (selected.type === "email_change") {
      toast.success(data.session
        ? "Đã xác nhận thay đổi địa chỉ email."
        : "Đã xác nhận mã. Nếu bạn nhận được mã ở địa chỉ còn lại, hãy nhập mã đó để hoàn tất.");
      setEmail("");
      setEnteringCode(false);
      return;
    }

    if (!data.session) return "Không thể mở phiên đăng nhập. Vui lòng thử lại.";

    if (selected.type === "invite") {
      router.replace("/reset-password?from=invite");
    } else {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.session.user.id)
        .eq("is_active", true);
      const destination = roles?.some(({ role }) => role === "teacher")
        ? "/teacher"
        : roles?.some(({ role }) => role === "student") ? "/student" : "/onboarding";
      router.replace(destination);
    }
    router.refresh();
  }

  return (
    <AuthShell title="Nhập mã xác nhận" subtitle="Dùng mã bạn nhận được qua email EHub">
      {enteringCode ? (
        <OtpCodeForm
          email={email}
          description={<>Nhập mã được gửi đến <strong>{email}</strong>.</>}
          onVerify={verifyCode}
          onBack={() => setEnteringCode(false)}
          backLabel="Sửa email hoặc loại mã"
        />
      ) : (
        <form onSubmit={openCodeForm} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="confirm-email">Địa chỉ email nhận mã</Label>
            <Input id="confirm-email" type="email" autoComplete="email" value={email}
              onChange={(event) => setEmail(event.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-purpose">Loại mã</Label>
            <select id="confirm-purpose" value={purpose} onChange={(event) => setPurpose(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              {purposes.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
            </select>
          </div>
          <Button type="submit" className="w-full">Tiếp tục</Button>
        </form>
      )}
      <div className="mt-4 flex justify-between text-sm text-primary">
        <Link href="/login" className="hover:underline">Đăng nhập</Link>
        <Link href="/forgot-password" className="hover:underline">Khôi phục mật khẩu</Link>
      </div>
    </AuthShell>
  );
}
