"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, MailCheck, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { otpCodeSchema } from "@/lib/validations/schemas";

interface OtpCodeFormProps {
  email: string;
  submitLabel?: string;
  backLabel?: string;
  description?: ReactNode;
  onVerify: (code: string) => Promise<string | void>;
  onResend?: () => Promise<string | void>;
  onBack?: () => void;
  footerSlot?: ReactNode;
}

/** Shared email OTP verification form with optional resend. */
export function OtpCodeForm({
  email,
  submitLabel = "Xác nhận mã",
  backLabel = "Dùng email khác",
  description,
  onVerify,
  onResend,
  onBack,
  footerSlot,
}: OtpCodeFormProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsed = otpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Vui lòng nhập mã xác nhận hợp lệ.");
      return;
    }

    setIsVerifying(true);
    try {
      const errMessage = await onVerify(parsed.data);
      if (errMessage) {
        setError(errMessage);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xác minh mã. Vui lòng thử lại."
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!onResend || isVerifying || isResending || cooldown > 0) return;
    setError(null);
    setIsResending(true);
    try {
      const errMessage = await onResend();
      if (errMessage) {
        setError(errMessage);
        return;
      }
      setCooldown(60);
      toast.success("Đã gửi mã xác nhận mới tới email của bạn.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể gửi lại mã xác nhận."
      );
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/15 text-accent">
          <MailCheck className="h-6 w-6" />
        </div>
        <p className="text-sm text-muted-foreground">
          {description ?? (
            <>
              Chúng tôi đã gửi mã xác nhận đến{" "}
              <span className="font-semibold text-foreground">{email}</span>. Vui lòng
              nhập mã bên dưới để tiếp tục.
            </>
          )}
        </p>
      </div>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="otp-code">Mã xác nhận</Label>
          <Input
            id="otp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            placeholder="000000"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 10));
              if (error) setError(null);
            }}
            className="text-center font-mono text-xl tracking-[0.35em]"
            autoFocus
          />
          <p className="text-xs text-muted-foreground">
            Kiểm tra hộp thư đến hoặc thư rác (Spam) để lấy mã xác nhận.
          </p>
        </div>

        <Button
          type="submit"
          className="w-full"
          disabled={isVerifying || isResending || code.length < 6}
        >
          {isVerifying ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {submitLabel}
        </Button>
      </form>

      <div className="flex flex-col gap-2 pt-1">
        {onResend ? <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={handleResend}
          disabled={isVerifying || isResending || cooldown > 0}
        >
          {isResending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RotateCw className="h-4 w-4" />
          )}
          {cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : "Gửi lại mã xác nhận"}
        </Button> : null}

        {onBack ? (
          <Button type="button" variant="ghost" className="w-full" onClick={onBack} disabled={isVerifying || isResending}>
            {backLabel}
          </Button>
        ) : null}
      </div>

      {footerSlot}
    </div>
  );
}
