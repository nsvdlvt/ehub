"use client";

import { useState } from "react";
import {
  Copy,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type {
  ExtractionTemplateConfig,
  ExtractionTemplateRecord,
  StructuredExtractionOutput,
} from "@/features/imports/document-types";

function splitCsvLines(val: string): string[] {
  return val
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function ExtractionTemplateManager({
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onTemplatesChange,
}: {
  templates: ExtractionTemplateRecord[];
  selectedTemplateId: string | null;
  onSelectTemplate: (id: string | null) => void;
  onTemplatesChange: (next: ExtractionTemplateRecord[]) => void;
}) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [questionPatterns, setQuestionPatterns] = useState("Câu {n}.\nQuestion {n}:");
  const [sectionMarkers, setSectionMarkers] = useState("PART I\nSECTION A\nPHẦN II");
  const [blankPatterns, setBlankPatterns] = useState("");
  const [passageHints, setPassageHints] = useState(
    "Read the following passage\nĐọc đoạn văn sau"
  );
  const [numberingStyle, setNumberingStyle] =
    useState<NonNullable<ExtractionTemplateConfig["numberingStyle"]>>("auto");
  const [answerColor, setAnswerColor] = useState("");
  const [answerColorSource, setAnswerColorSource] = useState<"background" | "font">("background");
  const [explanationColor, setExplanationColor] = useState("");
  const [explanationColorSource, setExplanationColorSource] = useState<"background" | "font">("background");
  const [answerColorEnabled, setAnswerColorEnabled] = useState(true);
  const [explanationHighlightEnabled, setExplanationHighlightEnabled] = useState(true);
  const [sampleText, setSampleText] = useState(
    "Câu 1. Thủ đô Việt Nam là gì?\nA. Hà Nội\nB. Huế"
  );
  const [previewResult, setPreviewResult] = useState<StructuredExtractionOutput | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const openNew = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setQuestionPatterns("Câu {n}.\nQuestion {n}:");
    setSectionMarkers("PART I\nSECTION A\nPHẦN II");
    setBlankPatterns("");
    setPassageHints("Read the following passage\nĐọc đoạn văn sau");
    setNumberingStyle("auto");
    setAnswerColor("");
    setAnswerColorSource("background");
    setExplanationColor("");
    setExplanationColorSource("background");
    setAnswerColorEnabled(true);
    setExplanationHighlightEnabled(true);
    setPreviewResult(null);
    setErr(null);
    setEditorOpen(true);
  };

  const openEdit = (tpl: ExtractionTemplateRecord) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setDescription(tpl.description ?? "");
    setQuestionPatterns(
      (tpl.configuration.questionHeadingPatterns ?? []).join("\n") || "Câu {n}."
    );
    setSectionMarkers((tpl.configuration.sectionMarkers ?? []).join("\n"));
    setBlankPatterns((tpl.configuration.numberedBlankPatterns ?? []).join("\n"));
    setPassageHints((tpl.configuration.passageHints ?? []).join("\n"));
    setNumberingStyle(tpl.configuration.numberingStyle ?? "auto");
    setAnswerColor(tpl.configuration.formattingHints?.answerColor ?? "");
    setAnswerColorSource(tpl.configuration.formattingHints?.answerColorSource ?? "background");
    setExplanationColor(tpl.configuration.formattingHints?.explanationColor ?? "");
    setExplanationColorSource(tpl.configuration.formattingHints?.explanationColorSource ?? "background");
    setAnswerColorEnabled(tpl.configuration.formattingHints?.answerColorEnabled ?? true);
    setExplanationHighlightEnabled(
      tpl.configuration.formattingHints?.explanationHighlightEnabled ?? true
    );
    setPreviewResult(null);
    setErr(null);
    setEditorOpen(true);
  };

  const buildConfig = (): ExtractionTemplateConfig => ({
    questionHeadingPatterns: splitCsvLines(questionPatterns),
    sectionMarkers: splitCsvLines(sectionMarkers),
    passageHints: splitCsvLines(passageHints),
    numberedBlankPatterns: splitCsvLines(blankPatterns),
    numberingStyle,
    formattingHints: {
      answerColorEnabled,
      answerColor: answerColor.trim() || undefined,
      answerColorSource,
      explanationColor: explanationColor.trim() || undefined,
      explanationColorSource,
      explanationHighlightEnabled,
    },
  });

  const handleSave = async () => {
    if (!name.trim()) {
      setErr("Vui lòng nhập tên mẫu.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const config = buildConfig();
      if (editingId) {
        const res = await fetch(`/api/teacher/extraction-templates/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), description, configuration: config }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể cập nhật mẫu.");
        onTemplatesChange(
          templates.map((t) => (t.id === editingId ? data.template : t))
        );
        onSelectTemplate(data.template.id);
      } else {
        const res = await fetch("/api/teacher/extraction-templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), description, configuration: config }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể tạo mẫu.");
        onTemplatesChange([data.template, ...templates]);
        onSelectTemplate(data.template.id);
      }
      setEditorOpen(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Lỗi lưu mẫu.");
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/teacher/extraction-templates/${id}`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.template) {
        onTemplatesChange([data.template, ...templates]);
        onSelectTemplate(data.template.id);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/teacher/extraction-templates/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const next = templates.filter((t) => t.id !== id);
        onTemplatesChange(next);
        if (selectedTemplateId === id) {
          onSelectTemplate(next[0]?.id ?? null);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/teacher/extraction-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          name,
          configuration: buildConfig(),
          sampleText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể xem trước.");
      setPreviewResult(data.preview);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Lỗi xem trước mẫu.");
    } finally {
      setBusy(false);
    }
  };

  const selectedTpl = templates.find((t) => t.id === selectedTemplateId) ?? null;

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 dark:border-indigo-900 dark:bg-indigo-950/20">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          Mẫu cấu trúc cá nhân ({templates.length})
        </span>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
        >
          <Plus className="h-3 w-3" />
          Tạo mẫu mới
        </button>
      </div>

      {templates.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">
          Chưa có mẫu cấu trúc nào. Bạn có thể tạo mẫu gợi ý nhận diện tiêu đề câu hỏi, phần, hoặc bài đọc để dùng lại cho các đề tương tự.
        </p>
      ) : (
        <div className="space-y-2">
          <select
            value={selectedTemplateId ?? ""}
            onChange={(e) => onSelectTemplate(e.target.value || null)}
            className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
          >
            <option value="">-- Chọn mẫu cấu trúc --</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          {selectedTpl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px]">
              <span className="truncate text-muted-foreground">
                {selectedTpl.description || "Gợi ý cấu trúc linh hoạt"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(selectedTpl)}
                  className="rounded p-1 hover:bg-muted"
                  title="Chỉnh sửa mẫu"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDuplicate(selectedTpl.id)}
                  className="rounded p-1 hover:bg-muted"
                  title="Nhân bản mẫu"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(selectedTpl.id)}
                  className="rounded p-1 text-destructive hover:bg-destructive/10"
                  title="Xóa mẫu"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold">
                {editingId ? "Chỉnh sửa mẫu trích xuất" : "Tạo mẫu trích xuất tái sử dụng"}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg p-1 hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {err && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {err}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Tên mẫu *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Đề Tiếng Anh THPT 4 kỹ năng"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Kiểu đánh số</label>
                <select
                  value={numberingStyle}
                  onChange={(e) =>
                    setNumberingStyle(
                      e.target.value as NonNullable<
                        ExtractionTemplateConfig["numberingStyle"]
                      >
                    )
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
                >
                  <option value="auto">Tự động thích ứng</option>
                  <option value="numeric">Liên tục (1, 2, 3...)</option>
                  <option value="roman_nested">Theo phần (I, II / 1, 2...)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Mô tả (tùy chọn)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Gợi ý cho đề có phần Reading / Sentence Ordering..."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">
                  Mẫu tiêu đề câu hỏi (dùng {"{n}"} cho số)
                </label>
                <textarea
                  rows={3}
                  value={questionPatterns}
                  onChange={(e) => setQuestionPatterns(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background p-2 font-mono text-[11px]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Dấu hiệu chia phần</label>
                <textarea
                  rows={3}
                  value={sectionMarkers}
                  onChange={(e) => setSectionMarkers(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background p-2 font-mono text-[11px]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Gợi ý nhận diện bài đọc</label>
                <textarea
                  rows={3}
                  value={passageHints}
                  onChange={(e) => setPassageHints(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background p-2 font-mono text-[11px]"
                />
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span>Mẫu chỗ trống, mỗi dòng một định dạng</span>
              <textarea rows={2} value={blankPatterns} placeholder={"<gap-{n}>"} onChange={(event) => setBlankPatterns(event.target.value)}
                className="block w-full rounded-lg border border-border bg-background p-2 font-mono" />
            </label>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={answerColorEnabled}
                  onChange={(e) => setAnswerColorEnabled(e.target.checked)}
                />
                Nhận diện đáp án theo màu nền xanh dương mặc định
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={explanationHighlightEnabled}
                  onChange={(e) => setExplanationHighlightEnabled(e.target.checked)}
                />
                Nhận diện màu đánh dấu lời giải
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: "Màu đáp án", placeholder: "blue", value: answerColor, setValue: setAnswerColor, source: answerColorSource, setSource: setAnswerColorSource },
                { label: "Màu lời giải", placeholder: "yellow", value: explanationColor, setValue: setExplanationColor, source: explanationColorSource, setSource: setExplanationColorSource },
              ].map((field) => (
                <div key={field.label} className="flex flex-wrap gap-2 text-xs">
                  <label className="space-y-1">
                    <span>{field.label}</span>
                    <input value={field.value} placeholder={field.placeholder} maxLength={20}
                      onChange={(event) => field.setValue(event.target.value)}
                      className="block w-28 rounded-lg border border-border bg-background p-2" />
                  </label>
                  <label className="space-y-1">
                    <span>Thuộc tính</span>
                    <select value={field.source}
                      onChange={(event) => field.setSource(event.target.value === "font" ? "font" : "background")}
                      className="block rounded-lg border border-border bg-background p-2">
                      <option value="background">Màu nền</option>
                      <option value="font">Màu chữ</option>
                    </select>
                  </label>
                </div>
              ))}
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Xem trước nhanh với văn bản mẫu</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePreview()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold hover:bg-muted"
                >
                  <Eye className="h-3 w-3" />
                  Chạy thử mẫu
                </button>
              </div>
              <textarea
                rows={3}
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                className="w-full rounded-lg border border-border bg-background p-2 font-mono text-[11px]"
              />
              {previewResult && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2 text-[11px] dark:border-emerald-900 dark:bg-emerald-950/20">
                  Nhận diện được <strong>{previewResult.questions.length}</strong> câu hỏi,{" "}
                  <strong>{previewResult.readingGroups.length}</strong> nhóm bài đọc.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Lưu mẫu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
