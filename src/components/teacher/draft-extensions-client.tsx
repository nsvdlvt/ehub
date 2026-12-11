"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Headphones,
  Loader2,
  Replace,
  Save,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { DraftWorkflowSteps } from "@/components/teacher/draft-workflow-steps";
import type {
  DraftExtensionsJson,
  HydratedAssignmentDraft,
} from "@/lib/classes/draft-types";
import type { AssignmentDraftFileItem } from "@/types/database";

const SOLUTION_ACCEPT = ".pdf,.doc,.docx,.png,.jpg,.jpeg";
const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.ogg,.webm";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getEmbedVideoUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.hostname.includes("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
    }
    if (url.hostname === "youtu.be") {
      const id = url.pathname.replace(/^\//, "");
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (url.hostname.includes("vimeo.com")) {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
    if (url.hostname.includes("loom.com") && url.pathname.includes("/share/")) {
      return trimmed.replace("/share/", "/embed/");
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function DraftExtensionsClient({
  classCode,
  className,
  initialDraft,
}: {
  classCode: string;
  className: string;
  initialDraft: HydratedAssignmentDraft;
}) {
  const router = useRouter();
  const solutionInputRef = useRef<HTMLInputElement | null>(null);
  const solutionReplaceRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioReplaceRef = useRef<HTMLInputElement | null>(null);

  const [extensions, setExtensions] = useState<DraftExtensionsJson>(() => ({
    solutionFiles:
      initialDraft.extensionsJson.solutionFiles.length > 0
        ? initialDraft.extensionsJson.solutionFiles
        : initialDraft.solutionFile
        ? [initialDraft.solutionFile]
        : [],
    solutionVideoUrl: initialDraft.extensionsJson.solutionVideoUrl ?? null,
    audioFiles: initialDraft.extensionsJson.audioFiles ?? [],
  }));
  const [videoInput, setVideoInput] = useState(
    initialDraft.extensionsJson.solutionVideoUrl ?? ""
  );
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<"solution" | "audio" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const validVideoUrl = useMemo(() => {
    if (!videoInput.trim()) return { valid: true, url: null, embed: null };
    const embed = getEmbedVideoUrl(videoInput);
    if (!embed) return { valid: false, url: null, embed: null };
    return { valid: true, url: videoInput.trim(), embed };
  }, [videoInput]);

  const totalPoints = useMemo(
    () => initialDraft.questions.reduce((acc, q) => acc + Number(q.points || 0), 0),
    [initialDraft.questions]
  );

  const uploadExtensionFile = async (
    file: File,
    role: "solution_file" | "listening_audio"
  ): Promise<AssignmentDraftFileItem | null> => {
    setError(null);
    setUploadingKind(role === "solution_file" ? "solution" : "audio");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("parseQuestions", "false");
      const res = await fetch(`/api/teacher/classes/${classCode}/assignments/upload`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.file) {
        throw new Error(data.error || "Không thể tải tệp lên Supabase Storage.");
      }
      return {
        id: crypto.randomUUID(),
        storageBucket: data.file.storageBucket,
        storagePath: data.file.storagePath,
        fileName: data.file.fileName,
        mimeType: data.file.mimeType,
        fileSize: data.file.fileSize,
        signedUrl: data.file.signedUrl,
        fileRole: role,
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải tệp thất bại.");
      return null;
    } finally {
      setUploadingKind(null);
    }
  };

  const handleSolutionFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    for (const file of Array.from(list)) {
      const uploaded = await uploadExtensionFile(file, "solution_file");
      if (uploaded) {
        setExtensions((prev) => ({
          ...prev,
          solutionFiles: [...prev.solutionFiles, uploaded],
        }));
      }
    }
  };

  const handleAudioFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    for (const file of Array.from(list)) {
      const uploaded = await uploadExtensionFile(file, "listening_audio");
      if (uploaded) {
        setExtensions((prev) => ({
          ...prev,
          audioFiles: [...prev.audioFiles, uploaded],
        }));
      }
    }
  };

  const handleReplaceSolution = async (file: File | null) => {
    if (!file || !replaceTargetId) return;
    const uploaded = await uploadExtensionFile(file, "solution_file");
    if (uploaded) {
      setExtensions((prev) => ({
        ...prev,
        solutionFiles: prev.solutionFiles.map((f) =>
          f.id === replaceTargetId ? uploaded : f
        ),
      }));
    }
    setReplaceTargetId(null);
  };

  const handleReplaceAudio = async (file: File | null) => {
    if (!file || !replaceTargetId) return;
    const uploaded = await uploadExtensionFile(file, "listening_audio");
    if (uploaded) {
      setExtensions((prev) => ({
        ...prev,
        audioFiles: prev.audioFiles.map((f) =>
          f.id === replaceTargetId ? uploaded : f
        ),
      }));
    }
    setReplaceTargetId(null);
  };

  const persistExtensions = async (nextHref?: string) => {
    if (!validVideoUrl.valid) {
      setError("Đường dẫn Video lời giải không hợp lệ (cần bắt đầu bằng https:// hoặc http://).");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: DraftExtensionsJson = {
        solutionFiles: extensions.solutionFiles,
        solutionVideoUrl: validVideoUrl.url,
        audioFiles: extensions.audioFiles,
      };
      const res = await fetch(
        `/api/teacher/classes/${classCode}/drafts/${initialDraft.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            solutionFile: extensions.solutionFiles[0] ?? null,
            extensionsJson: payload,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu tài nguyên mở rộng.");

      if (nextHref) {
        router.push(nextHref);
      } else {
        setNotice("Đã lưu tài nguyên mở rộng (lời giải, video, file nghe) vào bản nháp.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2">
      {/* Header + 3-Step Workflow Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <Link
            href={`/teacher/classes/${classCode}/assignments/create/${initialDraft.id}/review`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Bước 1: Đáp án
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Tài nguyên mở rộng — {initialDraft.title || `Lớp ${className}`}
          </h1>
          <p className="text-sm text-muted-foreground">
            Bổ sung tệp lời giải toàn bài, video chữa đề và file nghe Audio cho bài tập.
          </p>
        </div>

        <DraftWorkflowSteps
          classCode={classCode}
          draftId={initialDraft.id}
          activeStep="extensions"
          onNavigate={(href) => persistExtensions(href)}
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Hidden inputs for upload & replace */}
      <input
        ref={solutionInputRef}
        type="file"
        multiple
        accept={SOLUTION_ACCEPT}
        className="hidden"
        onChange={(e) => {
          void handleSolutionFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={solutionReplaceRef}
        type="file"
        accept={SOLUTION_ACCEPT}
        className="hidden"
        onChange={(e) => {
          void handleReplaceSolution(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        multiple
        accept={AUDIO_ACCEPT}
        className="hidden"
        onChange={(e) => {
          void handleAudioFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={audioReplaceRef}
        type="file"
        accept={AUDIO_ACCEPT}
        className="hidden"
        onChange={(e) => {
          void handleReplaceAudio(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Current Draft Summary */}
        <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Tóm tắt đề đang cấu hình
          </h2>
          <div className="space-y-2 text-sm">
            <p className="font-bold text-foreground">
              {initialDraft.title || "Bài tập chưa đặt tên"}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <span className="text-muted-foreground">Tổng câu hỏi</span>
                <p className="mt-0.5 text-lg font-bold">{initialDraft.questions.length}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <span className="text-muted-foreground">Tổng điểm</span>
                <p className="mt-0.5 text-lg font-bold">{totalPoints}</p>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tệp lời giải:</span>
                <strong>{extensions.solutionFiles.length} tệp</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Video chữa bài:</span>
                <strong>{validVideoUrl.url ? "Đã gắn" : "Chưa có"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">File nghe toàn bài:</span>
                <strong>{extensions.audioFiles.length} file</strong>
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistExtensions(
                  `/teacher/classes/${classCode}/assignments/create/${initialDraft.id}/publish`
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Tiếp tục: Thông tin bài tập
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistExtensions()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Lưu bước Mở rộng
            </button>
          </div>
        </aside>

        {/* Right Extension Panel (A, B, C) */}
        <div className="space-y-5 lg:col-span-8">
          {/* A. Lời giải toàn bài */}
          <section className="space-y-3 rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                  <FileText className="h-5 w-5 text-amber-600" />
                  Lời giải toàn bài
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Học sinh có thể xem lời giải sau khi làm bài, tùy theo quyền được cấu hình.
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingKind === "solution"}
                onClick={() => solutionInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {uploadingKind === "solution" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Thêm file lời giải
              </button>
            </div>

            {extensions.solutionFiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center text-xs text-muted-foreground">
                Hỗ trợ PDF, Word (.doc, .docx) và ảnh (.png, .jpg). Có thể tải lên nhiều tệp.
              </div>
            ) : (
              <div className="space-y-2">
                {extensions.solutionFiles.map((sf) => (
                  <div
                    key={sf.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">{sf.fileName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatFileSize(sf.fileSize)} · {sf.mimeType}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setReplaceTargetId(sf.id);
                          solutionReplaceRef.current?.click();
                        }}
                        className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted"
                        title="Thay thế tệp"
                      >
                        <Replace className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExtensions((prev) => ({
                            ...prev,
                            solutionFiles: prev.solutionFiles.filter((item) => item.id !== sf.id),
                          }))
                        }
                        className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-destructive"
                        title="Xóa tệp"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* B. Video lời giải toàn bài */}
          <section className="space-y-3 rounded-2xl border border-border bg-card p-6">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                <Video className="h-5 w-5 text-blue-600" />
                Video lời giải toàn bài
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Dán liên kết YouTube, Vimeo, Loom hoặc đường dẫn video trực tiếp. Tuân thủ
                quyền xem kết quả đã cấu hình.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={videoInput}
                onChange={(e) => setVideoInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-sm outline-none focus:border-blue-500"
              />
              {videoInput.trim() && (
                <button
                  type="button"
                  onClick={() => setVideoInput("")}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-destructive hover:bg-destructive/10"
                >
                  Xóa link
                </button>
              )}
            </div>

            {!validVideoUrl.valid && (
              <p className="text-xs text-destructive">
                URL video không đúng định dạng (chỉ hỗ trợ http/https hợp lệ).
              </p>
            )}

            {validVideoUrl.embed && (
              <div className="overflow-hidden rounded-xl border border-border bg-black">
                {/\.(mp4|webm|ogg)$/i.test(validVideoUrl.embed) ? (
                  <video controls src={validVideoUrl.embed} className="max-h-64 w-full" />
                ) : (
                  <iframe
                    src={validVideoUrl.embed}
                    title="Video lời giải"
                    className="aspect-video w-full"
                    allowFullScreen
                  />
                )}
              </div>
            )}
          </section>

          {/* C. Thêm file nghe cho toàn bài */}
          <section className="space-y-3 rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                  <Headphones className="h-5 w-5 text-indigo-600" />
                  Thêm file nghe cho toàn bài
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Hỗ trợ MP3, WAV, M4A, OGG, WEBM. Học sinh có thể phát trực tiếp ngay trong
                  giao diện làm bài (tách biệt với audio cấp câu hỏi).
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingKind === "audio"}
                onClick={() => audioInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                {uploadingKind === "audio" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Thêm file nghe (MP3)
              </button>
            </div>

            {extensions.audioFiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center text-xs text-muted-foreground">
                Chưa có file nghe nào cho toàn bài.
              </div>
            ) : (
              <div className="space-y-2.5">
                {extensions.audioFiles.map((af) => (
                  <div
                    key={af.id}
                    className="space-y-2 rounded-xl border border-border bg-background p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {af.fileName}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatFileSize(af.fileSize)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceTargetId(af.id);
                            audioReplaceRef.current?.click();
                          }}
                          className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted"
                          title="Thay thế audio"
                        >
                          <Replace className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExtensions((prev) => ({
                              ...prev,
                              audioFiles: prev.audioFiles.filter((item) => item.id !== af.id),
                            }))
                          }
                          className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-destructive"
                          title="Xóa audio"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {af.signedUrl && (
                      <audio controls src={af.signedUrl} className="h-9 w-full" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
