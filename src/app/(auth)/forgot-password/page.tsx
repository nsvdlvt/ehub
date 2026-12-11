"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { OtpCodeForm } from "@/components/auth/otp-code-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { forgotPasswordSchema } from "@/lib/validations/schemas";
import type { z } from "zod";

type ForgotFormValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const sendRecoveryCode = async (email: string) => {
    const supabase = createSupabaseBrowserClient();
    return supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
    });
  };

  const onSubmit = async (values: ForgotFormValues) => {
    setServerError(null);
    try {
      const { error } = await sendRecoveryCode(values.email);
      if (error) {
        setServerError(error.message);
        return;
      }
      setSentTo(values.email);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Không thể gửi mã khôi phục mật khẩu."
      );
    }
  };

  return (
    <AuthShell
      title="Đặt lại mật khẩu"
      subtitle={
        sentTo
          ? "Nhập mã khôi phục đã được gửi tới email của bạn"
          : "Nhập địa chỉ email để nhận mã khôi phục mật khẩu"
      }
    >
      {sentTo ? (
        <OtpCodeForm
          email={sentTo}
          submitLabel="Xác nhận mã khôi phục"
          onBack={() => setSentTo(null)}
          onVerify={async (code) => {
            const supabase = createSupabaseBrowserClient();
            const { error } = await supabase.auth.verifyOtp({
              email: sentTo,
              token: code,
              type: "recovery",
            });
            if (error) {
              return error.message;
            }
            toast.success("Xác minh mã thành công. Vui lòng đặt mật khẩu mới.");
            router.push("/reset-password");
            router.refresh();
          }}
          onResend={async () => {
            const { error } = await sendRecoveryCode(sentTo);
            if (error) {
              return error.message;
            }
          }}
          footerSlot={
            <p className="text-center text-sm text-muted-foreground">
              Đã nhớ mật khẩu?{" "}
              <Link href="/login" className="font-semibold text-primary hover:underline">
                Quay lại Đăng nhập
              </Link>
            </p>
          }
        />
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
              {serverError}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="email">Địa chỉ email</Label>
            <Input
              id="email"
              type="email"
              placeholder="ten@truonghoc.edu.vn"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Gửi mã xác nhận
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Đã nhớ mật khẩu?{" "}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Quay lại Đăng nhập
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
