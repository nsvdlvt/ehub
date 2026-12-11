"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/error-state";

export default function TeacherErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl py-12">
      <ErrorState
        title="Lỗi không gian giáo viên"
        message={
          error instanceof Error
            ? error.message
            : "Không thể tải trang giáo viên này. Vui lòng thử lại."
        }
        onRetry={retry}
      />
    </div>
  );
}
