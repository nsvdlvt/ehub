"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  MoveVertical,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

type FitMode = "custom" | "fit-width" | "fit-page";

interface PdfViewerProps {
  url: string;
  title?: string;
  className?: string;
  maxHeightClass?: string;
}

type PdfDocumentProxy = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageProxy>;
  destroy?: () => Promise<void>;
};

type PdfPageProxy = {
  getViewport: (params: { scale: number }) => { width: number; height: number };
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
    canvas?: HTMLCanvasElement;
  }) => { promise: Promise<void>; cancel: () => void };
  getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
};

export function PdfViewer(props: PdfViewerProps) {
  return <PdfViewerInner key={props.url} {...props} />;
}

function PdfViewerInner({
  url,
  title,
  className,
  maxHeightClass = "h-[70vh] min-h-[420px]",
}: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PdfDocumentProxy | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const textCacheRef = useRef<Map<number, string>>(new Map());

  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [scale, setScale] = useState(1.15);
  const [fitMode, setFitMode] = useState<FitMode>("fit-width");
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [renderingPage, setRenderingPage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [matchingPages, setMatchingPages] = useState<number[]>([]);
  const [matchCursor, setMatchCursor] = useState(0);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const loadingTask = pdfjs.getDocument({ url, withCredentials: false });
        const doc = (await loadingTask.promise) as unknown as PdfDocumentProxy;
        if (cancelled) {
          void doc.destroy?.();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? `Không thể tải tài liệu PDF (${err.message})`
              : "Không thể tải tài liệu PDF."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingDoc(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      void pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
    };
  }, [url]);

  const renderCurrentPage = useCallback(async () => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    const viewportEl = viewportRef.current;
    if (!doc || !canvas || !viewportEl || pageNumber < 1 || pageNumber > doc.numPages) {
      return;
    }

    renderTaskRef.current?.cancel();

    try {
      const page = await doc.getPage(pageNumber);
      setRenderingPage(true);
      const baseViewport = page.getViewport({ scale: 1 });

      let targetScale = scale;
      const availWidth = Math.max(280, viewportEl.clientWidth - 32);
      const availHeight = Math.max(320, viewportEl.clientHeight - 32);

      if (fitMode === "fit-width") {
        targetScale = Math.min(2.5, Math.max(0.4, availWidth / baseViewport.width));
      } else if (fitMode === "fit-page") {
        const widthRatio = availWidth / baseViewport.width;
        const heightRatio = availHeight / baseViewport.height;
        targetScale = Math.min(2.5, Math.max(0.4, Math.min(widthRatio, heightRatio)));
      }

      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const renderViewport = page.getViewport({ scale: targetScale * dpr });
      const cssViewport = page.getViewport({ scale: targetScale });

      canvas.width = Math.floor(renderViewport.width);
      canvas.height = Math.floor(renderViewport.height);
      canvas.style.width = `${Math.floor(cssViewport.width)}px`;
      canvas.style.height = `${Math.floor(cssViewport.height)}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const task = page.render({
        canvasContext: ctx,
        viewport: renderViewport,
        canvas,
      });
      renderTaskRef.current = task;
      await task.promise;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.toLowerCase().includes("cancel")) {
        setError("Lỗi hiển thị trang PDF.");
      }
    } finally {
      setRenderingPage(false);
    }
  }, [fitMode, pageNumber, scale]);

  useEffect(() => {
    if (!loadingDoc && numPages > 0) {
      const timer = setTimeout(() => {
        void renderCurrentPage();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [loadingDoc, numPages, renderCurrentPage]);

  useEffect(() => {
    const onResize = () => {
      if (fitMode !== "custom" && !loadingDoc && numPages > 0) {
        void renderCurrentPage();
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [fitMode, loadingDoc, numPages, renderCurrentPage]);

  useEffect(() => {
    const handler = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  const goToPage = (target: number) => {
    if (numPages <= 0) return;
    const clamped = Math.max(1, Math.min(numPages, target));
    setPageNumber(clamped);
    setPageInput(String(clamped));
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const doc = pdfDocRef.current;
    const q = searchQuery.trim().toLowerCase();
    if (!doc || !q) {
      setMatchingPages([]);
      return;
    }

    setSearching(true);
    try {
      const hits: number[] = [];
      for (let p = 1; p <= doc.numPages; p += 1) {
        let pageText = textCacheRef.current.get(p);
        if (pageText === undefined) {
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          pageText = content.items
            .map((it) => it.str ?? "")
            .join(" ")
            .toLowerCase();
          textCacheRef.current.set(p, pageText);
        }
        if (pageText.includes(q)) {
          hits.push(p);
        }
      }
      setMatchingPages(hits);
      setMatchCursor(0);
      if (hits.length > 0) {
        goToPage(hits[0]);
      }
    } finally {
      setSearching(false);
    }
  };

  const jumpMatch = (dir: 1 | -1) => {
    if (matchingPages.length === 0) return;
    const nextIdx = (matchCursor + dir + matchingPages.length) % matchingPages.length;
    setMatchCursor(nextIdx);
    goToPage(matchingPages[nextIdx]);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs",
        isFullscreen && "bg-background p-2",
        className
      )}
    >
      {/* Custom EHub PDF Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            disabled={pageNumber <= 1 || loadingDoc}
            onClick={() => goToPage(pageNumber - 1)}
            title="Trang trước"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-1 text-xs">
            <Input
              type="number"
              min={1}
              max={Math.max(1, numPages)}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = Number(pageInput);
                if (!Number.isNaN(parsed)) goToPage(parsed);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const parsed = Number(pageInput);
                  if (!Number.isNaN(parsed)) goToPage(parsed);
                }
              }}
              className="h-8 w-14 text-center font-mono text-xs"
              aria-label="Số trang"
            />
            <span className="text-muted-foreground">/ {numPages || "—"}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            disabled={pageNumber >= numPages || loadingDoc}
            onClick={() => goToPage(pageNumber + 1)}
            title="Trang tiếp theo"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => {
              setFitMode("custom");
              setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
            }}
            title="Thu nhỏ"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="min-w-[44px] text-center font-mono text-xs text-muted-foreground">
            {fitMode === "fit-width"
              ? "Ngang"
              : fitMode === "fit-page"
                ? "Trang"
                : `${Math.round(scale * 100)}%`}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => {
              setFitMode("custom");
              setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))));
            }}
            title="Phóng to"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant={fitMode === "fit-width" ? "secondary" : "outline"}
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => setFitMode("fit-width")}
            title="Vừa chiều rộng"
          >
            <MoveHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Vừa ngang</span>
          </Button>
          <Button
            type="button"
            variant={fitMode === "fit-page" ? "secondary" : "outline"}
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => setFitMode("fit-page")}
            title="Vừa cả trang"
          >
            <MoveVertical className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Vừa trang</span>
          </Button>
          <Button
            type="button"
            variant={searchOpen ? "secondary" : "outline"}
            size="icon"
            className="h-8 w-8"
            onClick={() => setSearchOpen((prev) => !prev)}
            title="Tìm trong tài liệu PDF"
          >
            <Search className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Optional PDF Search Bar */}
      {searchOpen ? (
        <form
          onSubmit={handleSearch}
          className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-3 py-2"
        >
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm từ khóa trong PDF..."
            className="h-8 max-w-xs text-xs"
          />
          <Button type="submit" size="sm" variant="secondary" className="h-8" disabled={searching}>
            {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Tìm"}
          </Button>
          {matchingPages.length > 0 ? (
            <div className="flex items-center gap-1.5 text-xs">
              <Badge variant="outline">
                {matchCursor + 1}/{matchingPages.length} trang khớp (Trang {matchingPages[matchCursor]})
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => jumpMatch(-1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => jumpMatch(1)}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : searchQuery.trim() && !searching ? (
            <span className="text-xs text-muted-foreground">Không tìm thấy từ khóa</span>
          ) : null}
        </form>
      ) : null}

      {/* PDF Canvas Area */}
      <div
        ref={viewportRef}
        className={cn(
          "relative flex-1 overflow-auto bg-slate-950/10 dark:bg-slate-950/60 p-4",
          isFullscreen ? "h-[calc(100vh-110px)]" : maxHeightClass
        )}
      >
        {loadingDoc ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span>Đang tải tài liệu PDF{title ? ` (${title})` : ""}...</span>
          </div>
        ) : error ? (
          <div className="flex h-full min-h-[300px] items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center text-sm text-destructive">
            {error}
          </div>
        ) : (
          <div className="relative mx-auto flex justify-center">
            {renderingPage ? (
              <div className="absolute right-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-lg bg-background/90 px-2.5 py-1 text-xs shadow-xs">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                Đang vẽ trang {pageNumber}...
              </div>
            ) : null}
            <canvas
              ref={canvasRef}
              className="rounded-lg bg-white shadow-md"
            />
          </div>
        )}
      </div>
    </div>
  );
}
