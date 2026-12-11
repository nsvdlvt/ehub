"use client";

import { useState } from "react";
import { FileWarning, ZoomIn, ZoomOut } from "lucide-react";
import { PdfViewer } from "@/components/documents/pdf-viewer";
import { OfficeViewer } from "@/components/documents/office-viewer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

interface DocumentViewerProps {
  url: string;
  fileName: string;
  mimeType?: string | null;
  className?: string;
}

const OFFICE_EXTS = new Set(["doc", "docx", "ppt", "pptx", "xls", "xlsx"]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

export function DocumentViewer({
  url,
  fileName,
  mimeType,
  className,
}: DocumentViewerProps) {
  const [imageZoom, setImageZoom] = useState(1);
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const isPdf = ext === "pdf" || mimeType === "application/pdf";
  const isOffice =
    OFFICE_EXTS.has(ext) ||
    Boolean(mimeType && (mimeType.includes("word") || mimeType.includes("officedocument") || mimeType.includes("ms-excel") || mimeType.includes("ms-powerpoint")));
  const isImage =
    IMAGE_EXTS.has(ext) || Boolean(mimeType && mimeType.startsWith("image/"));

  if (isPdf) {
    return <PdfViewer url={url} title={fileName} className={className} />;
  }

  if (isOffice) {
    return <OfficeViewer signedUrl={url} fileName={fileName} className={className} />;
  }

  if (isImage) {
    return (
      <div
        className={cn(
          "flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs",
          className
        )}
      >
        <div className="flex items-center justify-between border-b border-border bg-muted/50 px-3 py-2">
          <span className="truncate text-xs font-semibold">{fileName}</span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7"
              onClick={() => setImageZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <span className="min-w-[44px] text-center font-mono text-xs text-muted-foreground">
              {Math.round(imageZoom * 100)}%
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7"
              onClick={() => setImageZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="max-h-[70vh] overflow-auto bg-slate-950/10 dark:bg-slate-950/60 p-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={fileName}
            style={{ width: `${Math.round(imageZoom * 100)}%` }}
            className="mx-auto max-w-none rounded-lg object-contain shadow-sm"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
      <FileWarning className="h-5 w-5 text-amber-500 shrink-0" />
      <span>
        Không thể xem trước trực tiếp định dạng <strong>{ext || fileName}</strong>.
      </span>
    </div>
  );
}
