"use client";

import { useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Maximize2,
  Minimize2,
  Presentation,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

type OfficeEngine = "microsoft" | "google";

interface OfficeViewerProps {
  signedUrl: string;
  fileName: string;
  className?: string;
  heightClass?: string;
}

export function OfficeViewer({
  signedUrl,
  fileName,
  className,
  heightClass = "h-[70vh] min-h-[460px]",
}: OfficeViewerProps) {
  const [engine, setEngine] = useState<OfficeEngine>("microsoft");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const isRemoteHttps = /^https:\/\//i.test(signedUrl);

  const viewerSrc =
    engine === "microsoft"
      ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(signedUrl)}`
      : `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(signedUrl)}`;

  const FileIcon =
    ext.startsWith("xls")
      ? FileSpreadsheet
      : ext.startsWith("ppt")
        ? Presentation
        : FileText;

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs",
        fullscreen && "fixed inset-4 z-50 bg-card shadow-2xl",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileIcon className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate text-xs font-semibold">{fileName}</span>
          <Badge variant="outline" className="text-[10px] uppercase">
            {ext || "OFFICE"}
          </Badge>
          <Badge variant="secondary" className="hidden sm:inline-flex text-[10px]">
            Chỉ xem (giữ nguyên định dạng)
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={engine === "microsoft" ? "secondary" : "ghost"}
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setEngine("microsoft")}
          >
            Office Online
          </Button>
          <Button
            type="button"
            variant={engine === "google" ? "secondary" : "ghost"}
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setEngine("google")}
          >
            Google Viewer
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Tải lại khung xem tài liệu"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? "Thu nhỏ" : "Phóng toàn màn hình"}
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {!isRemoteHttps ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertCircle className="h-8 w-8 text-amber-500" />
          <div className="max-w-md space-y-1">
            <p className="text-sm font-semibold">
              Bản xem trước Office Online cần URL đã lưu trên Supabase Storage
            </p>
            <p className="text-xs text-muted-foreground">
              Tệp <strong>{fileName}</strong> hiện là tệp cục bộ chưa tải lên máy chủ. Khi bạn lưu bản nháp hoặc giao bài tập, hệ thống sẽ tạo Signed URL HTTPS bảo mật để Microsoft Office Web Viewer hiển thị nguyên bản.
            </p>
          </div>
        </div>
      ) : (
        <div className={cn("relative w-full bg-white", fullscreen ? "flex-1" : heightClass)}>
          <iframe
            key={`${engine}-${reloadNonce}-${signedUrl}`}
            src={viewerSrc}
            title={`Trình xem tài liệu Office: ${fileName}`}
            className="h-full w-full border-0"
            allowFullScreen
          />
          <div className="flex items-center justify-between border-t border-border bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
            <span>
              Đang hiển thị nguyên bản bằng{" "}
              {engine === "microsoft" ? "Microsoft Office Web Viewer" : "Google Docs Viewer"}.
            </span>
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Mở liên kết an toàn
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
