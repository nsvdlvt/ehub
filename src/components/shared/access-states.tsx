import Link from "next/link";
import { Clock, LogIn, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AccessDeniedState({
  title = "Không có quyền truy cập",
  message = "Bạn không có quyền xem tài nguyên này hoặc tài nguyên thuộc về tài khoản khác.",
  backHref = "/",
  backLabel = "Quay lại Tổng quan",
}: {
  title?: string;
  message?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-border bg-card/60 px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
        <ShieldAlert className="h-7 w-7" />
      </div>
      <h2 className="text-xl font-bold tracking-tight">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">{message}</p>
      <Button asChild className="mt-6">
        <Link href={backHref}>{backLabel}</Link>
      </Button>
    </div>
  );
}

export function SessionExpiredState({
  redirectTo = "/login",
}: {
  redirectTo?: string;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/5 px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
        <Clock className="h-7 w-7" />
      </div>
      <h2 className="text-xl font-bold tracking-tight">Phiên đăng nhập đã hết hạn</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Phiên xác thực của bạn đã hết hạn để đảm bảo an toàn. Vui lòng đăng nhập lại để tiếp tục.
      </p>
      <Button asChild className="mt-6">
        <Link href={redirectTo}>
          <LogIn className="h-4 w-4" />
          Đăng nhập lại
        </Link>
      </Button>
    </div>
  );
}
