import Link from "next/link";
import { FileQuestion, Home, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <FileQuestion className="h-8 w-8" />
      </div>
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">
        Lỗi 404
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
        Không tìm thấy trang
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Trang bạn đang tìm kiếm không tồn tại, đã được di chuyển hoặc bạn không có quyền truy cập.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button variant="outline" asChild>
          <Link href="/">
            <Home className="h-4 w-4" />
            Trang chủ
          </Link>
        </Button>
        <Button asChild>
          <Link href="/teacher">
            <LayoutDashboard className="h-4 w-4" />
            Đi tới Tổng quan
          </Link>
        </Button>
      </div>
    </div>
  );
}
