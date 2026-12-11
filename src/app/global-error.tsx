"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error("Global error:", error);
  }, [error]);

  return (
    <html lang="vi">
      <body className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 p-6 font-sans">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-lg">
          <h2 className="text-xl font-bold">Lỗi ứng dụng không mong muốn</h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Đã xảy ra sự cố khi tải EHub. Bạn có thể thử lại hoặc quay về trang chủ.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {retry ? (
              <button
                type="button"
                onClick={() => retry()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 cursor-pointer"
              >
                Thử lại
              </button>
            ) : null}
            <Link
              href="/"
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium"
            >
              Về trang chủ
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
