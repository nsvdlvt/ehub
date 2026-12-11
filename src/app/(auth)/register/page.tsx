"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, GraduationCap, Loader2, Users } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { OtpCodeForm } from "@/components/auth/otp-code-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { registerSchema } from "@/lib/validations/schemas";
import type { z } from "zod";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";

type RegisterFormValues = z.infer<typeof registerSchema>;

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultRole =
    searchParams.get("role") === "teacher" ? "teacher" : "student";

  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState<{
    email: string;
    fullName: string;
    role: "teacher" | "student";
  } | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      confirmPassword: "",
      role: defaultRole,
    },
  });

  const selectedRole = watch("role");

  const completeEnrollment = async (
    fullName: string,
    role: "teacher" | "student"
  ): Promise<string | null> => {
    const enrollRes = await fetch("/api/auth/enroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName,
        role,
      }),
    });
    const enrollJson = await enrollRes.json();
    if (!enrollRes.ok) {
      return enrollJson.error ?? "Không thể hoàn tất thiết lập tài khoản.";
    }
    toast.success("Tạo tài khoản thành công!");
    router.push(enrollJson.redirectTo);
    router.refresh();
    return null;
  };

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      // 1. Sign up with Supabase Auth
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            full_name: values.fullName,
            intended_role: values.role,
          },
        },
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      // 2. If session exists immediately (email confirmation disabled), enroll now
      if (data.session) {
        const enrollError = await completeEnrollment(values.fullName, values.role);
        if (enrollError) {
          setServerError(enrollError);
        }
        return;
      }

      // 3. Otherwise prompt for the 6-digit verification code sent to email
      setPendingVerification({
        email: values.email,
        fullName: values.fullName,
        role: values.role,
      });
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Đăng ký thất bại. Vui lòng thử lại."
      );
    }
  };

  if (pendingVerification) {
    return (
      <AuthShell
        title="Nhập mã xác nhận"
        subtitle="Còn một bước cuối để kích hoạt tài khoản EHub của bạn"
      >
        <OtpCodeForm
          email={pendingVerification.email}
          submitLabel="Xác minh & Tạo tài khoản"
          backLabel="Chỉnh sửa thông tin đăng ký"
          onBack={() => setPendingVerification(null)}
          onVerify={async (code) => {
            const supabase = createSupabaseBrowserClient();
            const { data: existingSession } = await supabase.auth.getSession();
            const alreadyVerified =
              existingSession.session?.user.email?.toLowerCase() ===
              pendingVerification.email.toLowerCase();

            if (!alreadyVerified) {
              const { data, error } = await supabase.auth.verifyOtp({
                email: pendingVerification.email,
                token: code,
                type: "signup",
              });

              if (error) {
                return error.message;
              }

              if (!data.session) {
                return "Xác minh thành công, vui lòng đăng nhập để tiếp tục.";
              }
            }

            const enrollError = await completeEnrollment(
              pendingVerification.fullName,
              pendingVerification.role
            );
            if (enrollError) {
              return enrollError;
            }
          }}
          onResend={async () => {
            const supabase = createSupabaseBrowserClient();
            const { error } = await supabase.auth.resend({
              type: "signup",
              email: pendingVerification.email,
            });
            if (error) {
              return error.message;
            }
          }}
          footerSlot={
            <p className="text-center text-sm text-muted-foreground">
              Đã xác minh tài khoản?{" "}
              <Link href="/login" className="font-semibold text-primary hover:underline">
                Đăng nhập
              </Link>
            </p>
          }
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Tạo tài khoản EHub"
      subtitle="Chọn vai trò và điền thông tin để bắt đầu"
    >
      <div className="space-y-5">
        <GoogleSignInButton label="Đăng ký với Google" redirectTo="/onboarding" />

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2.5 text-muted-foreground">Hoặc đăng ký bằng email</span>
          </div>
        </div>

        {serverError ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
            {serverError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Role Selector (Teacher / Student) */}
          <div className="space-y-1.5">
            <Label>Vai trò tài khoản</Label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setValue("role", "student")}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-medium transition-colors cursor-pointer",
                  selectedRole === "student"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border hover:bg-secondary"
                )}
              >
                <GraduationCap className="h-4 w-4" />
                Học sinh
              </button>
              <button
                type="button"
                onClick={() => setValue("role", "teacher")}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-medium transition-colors cursor-pointer",
                  selectedRole === "teacher"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border hover:bg-secondary"
                )}
              >
                <Users className="h-4 w-4" />
                Giáo viên
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fullName">Họ và tên</Label>
            <Input
              id="fullName"
              placeholder="Nguyễn Văn An"
              autoComplete="name"
              {...register("fullName")}
            />
            {errors.fullName ? (
              <p className="text-xs text-destructive">{errors.fullName.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Địa chỉ email</Label>
            <Input
              id="email"
              type="email"
              placeholder="an@truonghoc.edu.vn"
              autoComplete="email"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Mật khẩu</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Tối thiểu 8 ký tự, 1 chữ hoa, 1 chữ số"
                className="pr-10"
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password ? (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">Xác nhận mật khẩu</Label>
            <Input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              placeholder="Nhập lại mật khẩu"
              {...register("confirmPassword")}
            />
            {errors.confirmPassword ? (
              <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isSubmitting ? "Đang tạo tài khoản..." : "Tạo tài khoản"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Đã có tài khoản?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Đăng nhập
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
