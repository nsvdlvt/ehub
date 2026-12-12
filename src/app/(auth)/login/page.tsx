"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { OtpCodeForm } from "@/components/auth/otp-code-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { loginSchema } from "@/lib/validations/schemas";
import type { z } from "zod";
import { toast } from "sonner";

type LoginFormValues = z.infer<typeof loginSchema>;

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo") || "";
  const urlError = searchParams.get("error");

  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(urlError);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [verifyingUnconfirmed, setVerifyingUnconfirmed] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: true,
    },
  });

  const routeAuthenticatedUser = async (
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    userId: string
  ) => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("onboarding_completed, school_id")
      .eq("id", userId)
      .maybeSingle();

    const { data: roleRows } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("is_active", true);

    const roles = (roleRows ?? []).map((r) => r.role);

    if (!profile?.onboarding_completed || !profile?.school_id || roles.length === 0) {
      router.push("/onboarding");
      router.refresh();
      return;
    }

    toast.success("Chào mừng bạn quay lại EHub");
    if (redirectTo && redirectTo.startsWith("/")) {
      router.push(redirectTo);
    } else if (roles.includes("teacher")) {
      router.push("/teacher");
    } else {
      router.push("/student");
    }
    router.refresh();
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    setUnconfirmedEmail(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error || !data.user) {
        const message = error?.message ?? "Email hoặc mật khẩu không chính xác.";
        setServerError(message);
        if (error?.code === "email_not_confirmed") {
          setUnconfirmedEmail(values.email);
        }
        return;
      }

      await routeAuthenticatedUser(supabase, data.user.id);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Dịch vụ xác thực hiện không khả dụng."
      );
    }
  };

  const handleOpenOtpVerification = async () => {
    if (!unconfirmedEmail || sendingCode) return;
    setSendingCode(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: unconfirmedEmail,
      });
      if (error) {
        setServerError(error.message);
        return;
      }
      toast.success("Đã gửi mã xác nhận qua email của bạn.");
      setVerifyingUnconfirmed(true);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Không thể gửi mã xác nhận."
      );
    } finally {
      setSendingCode(false);
    }
  };

  if (verifyingUnconfirmed && unconfirmedEmail) {
    return (
      <AuthShell
        title="Xác minh email"
        subtitle="Nhập mã xác nhận đã gửi để kích hoạt tài khoản của bạn"
      >
        <OtpCodeForm
          email={unconfirmedEmail}
          submitLabel="Xác nhận & Đăng nhập"
          backLabel="Quay lại Đăng nhập"
          onBack={() => {
            setVerifyingUnconfirmed(false);
            setServerError(null);
          }}
          onVerify={async (code) => {
            const supabase = createSupabaseBrowserClient();
            const { data, error } = await supabase.auth.verifyOtp({
              email: unconfirmedEmail,
              token: code,
              type: "signup",
            });
            if (error) {
              return error.message;
            }
            if (!data.user) {
              return "Xác minh thành công. Vui lòng đăng nhập lại.";
            }
            await routeAuthenticatedUser(supabase, data.user.id);
          }}
          onResend={async () => {
            const supabase = createSupabaseBrowserClient();
            const { error } = await supabase.auth.resend({
              type: "signup",
              email: unconfirmedEmail,
            });
            if (error) {
              return error.message;
            }
          }}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Đăng nhập EHub"
      subtitle="Truy cập không gian giảng dạy hoặc học tập của bạn"
    >
      <div className="space-y-5">
        <GoogleSignInButton redirectTo={redirectTo || "/teacher"} />

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2.5 text-muted-foreground">Hoặc tiếp tục với email</span>
          </div>
        </div>

        {serverError ? (
          <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
            <p>{serverError}</p>
            {unconfirmedEmail ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full border-destructive/30 bg-background text-foreground hover:bg-muted"
                onClick={handleOpenOtpVerification}
                disabled={sendingCode}
              >
                {sendingCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Gửi mã xác nhận qua email
              </Button>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Địa chỉ email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="ten@truonghoc.edu.vn"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Mật khẩu</Label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-primary hover:underline"
              >
                Quên mật khẩu?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu của bạn"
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

          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-input accent-primary"
              {...register("rememberMe")}
            />
            Ghi nhớ phiên đăng nhập trên thiết bị này
          </label>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isSubmitting ? "Đang đăng nhập..." : "Đăng nhập"}
          </Button>
        </form>

        <Link href="/auth/confirm" className="block text-center text-sm font-semibold text-primary hover:underline">
          Nhập mã từ email
        </Link>
        <p className="text-center text-sm text-muted-foreground">
          Chưa có tài khoản EHub?{" "}
          <Link href="/register" className="font-semibold text-primary hover:underline">
            Tạo tài khoản mới
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
