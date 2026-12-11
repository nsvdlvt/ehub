"use client";

import { useRef, useState, type DragEvent } from "react";
import { FileUp, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

interface FileUploaderProps {
  accept?: string;
  maxSizeMb?: number;
  selectedFile: File | null;
  onFileSelect: (file: File | null) => void;
  helperText?: string;
  disabled?: boolean;
  className?: string;
}

export function FileUploader({
  accept = ".pdf,.docx,.png,.jpg,.jpeg",
  maxSizeMb = 25,
  selectedFile,
  onFileSelect,
  helperText = "Hỗ trợ PDF, Word (.docx), PNG, JPG tối đa 25 MB",
  disabled = false,
  className,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateAndSet = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > maxSizeMb * 1024 * 1024) {
      setError(`Tệp vượt quá giới hạn ${maxSizeMb} MB.`);
      return;
    }
    onFileSelect(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    validateAndSet(e.dataTransfer.files?.[0]);
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !disabled && inputRef.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors",
          dragging
            ? "border-primary bg-primary/5"
            : "border-border bg-card hover:border-primary/50 hover:bg-muted/40",
          disabled && "cursor-not-allowed opacity-60"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          disabled={disabled}
          onChange={(e) => validateAndSet(e.target.files?.[0])}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <FileUp className="h-6 w-6" />
        </div>
        <p className="text-sm font-medium">
          Kéo thả tài liệu vào đây, hoặc <span className="text-primary underline">chọn tệp</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{helperText}</p>
      </div>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {selectedFile ? (
        <div className="flex items-center justify-between rounded-xl border border-border bg-card px-3.5 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{selectedFile.name}</p>
              <p className="text-xs text-muted-foreground">
                {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.stopPropagation();
              onFileSelect(null);
            }}
            disabled={disabled}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
