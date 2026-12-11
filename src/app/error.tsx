"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";

export default function RootErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const message =
    error instanceof Error
      ? error.message
      : "Đã xảy ra lỗi không mong muốn khi hiển thị trang này.";

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center p-6">
      <ErrorState
        title="Không thể tải trang"
        message={message}
        onRetry={retry}
        className="w-full"
      />
      <Button variant="ghost" asChild className="mt-4">
        <Link href="/">Về trang chủ</Link>
      </Button>
    </div>
  );
}
