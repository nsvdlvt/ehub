"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckSquare,
  Download,
  Edit3,
  Eye,
  FileUp,
  Folder,
  FolderPlus,
  Heart,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/shared/search-input";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { ParsedImportedQuestion } from "@/features/imports/ocr-provider";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { FileUploader } from "@/components/shared/file-uploader";
import { DIFFICULTY_LABELS, QUESTION_TYPE_LABELS } from "@/constants/app";
import { formatDateTime } from "@/lib/utils/cn";
import type {
  DifficultyLevel,
  QuestionBankItem,
  QuestionFolder,
  QuestionType,
  RichTextDoc,
} from "@/types/database";
import { toast } from "sonner";

export interface QuestionBankRow extends QuestionBankItem {
  subject_name?: string | null;
  grade_name?: string | null;
  folder_name?: string | null;
}

function makeDoc(text = ""): RichTextDoc {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  };
}

interface QuestionFormState {
  id?: string;
  folderId: string;
  subjectId: string;
  gradeId: string;
  chapter: string;
  topic: string;
  question_type: QuestionType;
  prompt_json: RichTextDoc;
  prompt_text: string;
  points: number;
  difficulty: DifficultyLevel;
  tagsText: string;
  explanation_json: RichTextDoc | null;
  acceptedAnswersText: string;
  sampleAnswer: string;
  options: Array<{
    label: string;
    content_text: string;
    match_target: string;
    is_correct: boolean;
  }>;
}

function defaultFormState(): QuestionFormState {
  return {
    folderId: "none",
    subjectId: "none",
    gradeId: "none",
    chapter: "",
    topic: "",
    question_type: "single_choice",
    prompt_json: makeDoc(""),
    prompt_text: "",
    points: 1,
    difficulty: "medium",
    tagsText: "",
    explanation_json: makeDoc(""),
    acceptedAnswersText: "",
    sampleAnswer: "",
    options: [
      { label: "A", content_text: "", match_target: "", is_correct: true },
      { label: "B", content_text: "", match_target: "", is_correct: false },
      { label: "C", content_text: "", match_target: "", is_correct: false },
      { label: "D", content_text: "", match_target: "", is_correct: false },
    ],
  };
}

export function QuestionBankClient({
  initialItems,
  initialFolders,
  subjects,
  grades,
  exams,
}: {
  initialItems: QuestionBankRow[];
  initialFolders: QuestionFolder[];
  subjects: Array<{ id: string; name: string }>;
  grades: Array<{ id: string; name: string }>;
  exams: Array<{ id: string; title: string; status: string }>;
}) {
  const router = useRouter();
  const [items, setItems] = useState<QuestionBankRow[]>(initialItems);
  const [folders, setFolders] = useState<QuestionFolder[]>(initialFolders);

  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [chapterFilter, setChapterFilter] = useState("all");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [folderFilter, setFolderFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewItem, setPreviewItem] = useState<QuestionBankRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuestionBankRow | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<QuestionFormState>(defaultFormState);
  const [saving, setSaving] = useState(false);

  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState("#4f46e5");
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [addToExamOpen, setAddToExamOpen] = useState(false);
  const [targetExamId, setTargetExamId] = useState(exams[0]?.id ?? "");
  const [addingToExam, setAddingToExam] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importedQuestions, setImportedQuestions] = useState<ParsedImportedQuestion[]>([]);
  const [importSubjectId, setImportSubjectId] = useState("none");
  const [importFolderId, setImportFolderId] = useState("none");

  const chapters = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.chapter?.trim()) set.add(item.chapter.trim());
    }
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (subjectFilter !== "all" && item.subject_id !== subjectFilter) return false;
      if (gradeFilter !== "all" && item.grade_id !== gradeFilter) return false;
      if (chapterFilter !== "all" && item.chapter !== chapterFilter) return false;
      if (difficultyFilter !== "all" && item.difficulty !== difficultyFilter) return false;
      if (typeFilter !== "all" && item.question_type !== typeFilter) return false;
      if (folderFilter !== "all") {
        if (folderFilter === "unfiled" && item.folder_id !== null) return false;
        if (folderFilter !== "unfiled" && item.folder_id !== folderFilter) return false;
      }
      if (favoritesOnly && !item.is_favorite) return false;
      if (q) {
        const matchPrompt = item.prompt_text.toLowerCase().includes(q);
        const matchTopic = (item.topic ?? "").toLowerCase().includes(q);
        const matchChapter = (item.chapter ?? "").toLowerCase().includes(q);
        const matchTags = (item.tags ?? []).some((t) => t.toLowerCase().includes(q));
        return matchPrompt || matchTopic || matchChapter || matchTags;
      }
      return true;
    });
  }, [
    items,
    search,
    subjectFilter,
    gradeFilter,
    chapterFilter,
    difficultyFilter,
    typeFilter,
    folderFilter,
    favoritesOnly,
  ]);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((i) => i.id));
    }
  };

  const handleToggleFavorite = async (item: QuestionBankRow) => {
    const nextFav = !item.is_favorite;
    setItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, is_favorite: nextFav } : x))
    );
    const res = await fetch(`/api/teacher/question-bank/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_favorite: nextFav }),
    });
    if (!res.ok) {
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, is_favorite: !nextFav } : x))
      );
      toast.error("Không thể cập nhật yêu thích");
    }
  };

  const openCreateModal = () => {
    setForm(defaultFormState());
    setEditorOpen(true);
  };

  const openEditModal = (item: QuestionBankRow) => {
    const opts = Array.isArray(item.options_json)
      ? item.options_json.map((o, idx) => ({
          label: o.label || String.fromCharCode(65 + idx),
          content_text: o.content_text || "",
          match_target: o.match_target || "",
          is_correct: Boolean(o.is_correct),
        }))
      : [];

    setForm({
      id: item.id,
      folderId: item.folder_id ?? "none",
      subjectId: item.subject_id ?? "none",
      gradeId: item.grade_id ?? "none",
      chapter: item.chapter ?? "",
      topic: item.topic ?? "",
      question_type: item.question_type,
      prompt_json: item.prompt_json ?? makeDoc(item.prompt_text),
      prompt_text: item.prompt_text,
      points: Number(item.points ?? 1),
      difficulty: item.difficulty,
      tagsText: (item.tags ?? []).join(", "),
      explanation_json: item.explanation_json ?? makeDoc(""),
      acceptedAnswersText: Array.isArray(item.answer_key?.accepted_answers)
        ? (item.answer_key.accepted_answers as string[]).join(", ")
        : "",
      sampleAnswer: String(item.answer_key?.sample_answer ?? ""),
      options: opts,
    });
    setEditorOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.prompt_text.trim()) {
      toast.error("Vui lòng nhập nội dung câu hỏi");
      return;
    }

    setSaving(true);
    try {
      const answerKey: Record<string, unknown> = {};
      if (form.question_type === "fill_in_blank") {
        answerKey.accepted_answers = form.acceptedAnswersText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (
        form.question_type === "short_answer" ||
        form.question_type === "essay" ||
        form.question_type === "file_upload"
      ) {
        answerKey.sample_answer = form.sampleAnswer;
      }

      const payload = {
        folderId: form.folderId === "none" ? null : form.folderId,
        subjectId: form.subjectId === "none" ? null : form.subjectId,
        gradeId: form.gradeId === "none" ? null : form.gradeId,
        chapter: form.chapter.trim() || null,
        topic: form.topic.trim() || null,
        question_type: form.question_type,
        prompt_json: form.prompt_json,
        prompt_text: form.prompt_text.trim(),
        options_json: form.options.map((opt, idx) => ({
          label: opt.label,
          content_json: makeDoc(opt.content_text),
          content_text: opt.content_text,
          match_target: opt.match_target || null,
          is_correct: opt.is_correct,
          order_index: idx,
        })),
        answer_key: answerKey,
        explanation_json: form.explanation_json,
        points: form.points,
        difficulty: form.difficulty,
        tags: form.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        changeSummary: form.id
          ? "Chỉnh sửa từ Ngân hàng câu hỏi"
          : "Tạo mới trong Ngân hàng câu hỏi",
      };

      const url = form.id
        ? `/api/teacher/question-bank/${form.id}`
        : "/api/teacher/question-bank";
      const method = form.id ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể lưu câu hỏi");
        return;
      }

      const subjName =
        subjects.find((s) => s.id === json.item.subject_id)?.name ?? null;
      const grName = grades.find((g) => g.id === json.item.grade_id)?.name ?? null;
      const fldName = folders.find((f) => f.id === json.item.folder_id)?.name ?? null;
      const enriched: QuestionBankRow = {
        ...json.item,
        subject_name: subjName,
        grade_name: grName,
        folder_name: fldName,
      };

      if (form.id) {
        setItems((prev) => prev.map((x) => (x.id === form.id ? enriched : x)));
        toast.success("Đã cập nhật câu hỏi");
      } else {
        setItems((prev) => [enriched, ...prev]);
        toast.success("Đã thêm câu hỏi vào ngân hàng");
      }
      setEditorOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/teacher/question-bank/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Không thể xóa câu hỏi");
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== deleteTarget.id));
    setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
    setDeleteTarget(null);
    toast.success("Đã xóa câu hỏi");
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) return;
    setCreatingFolder(true);
    try {
      const res = await fetch("/api/teacher/question-bank/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: folderName.trim(), color: folderColor }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo thư mục");
        return;
      }
      setFolders((prev) => [...prev, json.folder]);
      setFolderName("");
      setFolderOpen(false);
      toast.success("Đã tạo thư mục");
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleAddToExam = async () => {
    if (!targetExamId || selectedIds.length === 0) return;
    setAddingToExam(true);
    try {
      const res = await fetch("/api/teacher/question-bank/add-to-exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: targetExamId,
          questionBankIds: selectedIds,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể thêm câu hỏi vào đề thi");
        return;
      }
      toast.success(`Đã thêm ${json.addedCount} câu hỏi vào đề thi!`);
      setAddToExamOpen(false);
      setSelectedIds([]);
      router.refresh();
    } finally {
      setAddingToExam(false);
    }
  };

  const handleExportCsv = () => {
    const target =
      selectedIds.length > 0
        ? items.filter((i) => selectedIds.includes(i.id))
        : filtered;
    const header = [
      "Loại câu hỏi",
      "Độ khó",
      "Điểm",
      "Môn học",
      "Khối lớp",
      "Chương",
      "Chủ đề",
      "Nội dung câu hỏi",
      "Các lựa chọn",
      "Thẻ",
    ];
    const rows = target.map((q) => [
      QUESTION_TYPE_LABELS[q.question_type] ?? q.question_type,
      DIFFICULTY_LABELS[q.difficulty] ?? q.difficulty,
      q.points,
      `"${(q.subject_name ?? "").replace(/"/g, '""')}"`,
      `"${(q.grade_name ?? "").replace(/"/g, '""')}"`,
      `"${(q.chapter ?? "").replace(/"/g, '""')}"`,
      `"${(q.topic ?? "").replace(/"/g, '""')}"`,
      `"${q.prompt_text.replace(/"/g, '""')}"`,
      `"${(q.options_json ?? [])
        .map((o) => `${o.label}. ${o.content_text}${o.is_correct ? " (*)" : ""}`)
        .join(" | ")
        .replace(/"/g, '""')}"`,
      `"${(q.tags ?? []).join(", ")}"`,
    ]);
    const csv = "\uFEFF" + [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ehub-ngan-hang-cau-hoi-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất ${target.length} câu hỏi`);
  };

  const handleParseImportFile = async () => {
    if (!importFile) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("action", "parse");
      fd.append("file", importFile);
      const res = await fetch("/api/teacher/question-bank/import", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Nhập tài liệu thất bại");
        return;
      }
      setImportNotice(json.notice ?? null);
      setImportedQuestions(
        Array.isArray(json.questions) && json.questions.length > 0
          ? json.questions
          : [
              {
                question_type: "single_choice",
                prompt_text: "",
                points: 1,
                options: [
                  { label: "A", content_text: "", is_correct: false },
                  { label: "B", content_text: "", is_correct: false },
                  { label: "C", content_text: "", is_correct: false },
                  { label: "D", content_text: "", is_correct: false },
                ],
              },
            ]
      );
      toast.success("Đã trích xuất tài liệu — vui lòng kiểm tra lại bên dưới trước khi lưu");
    } finally {
      setImporting(false);
    }
  };

  const handleCommitImport = async () => {
    const valid = importedQuestions.filter((q) => q.prompt_text.trim().length > 0);
    if (valid.length === 0) {
      toast.error("Vui lòng thêm ít nhất một câu hỏi có nội dung");
      return;
    }
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("action", "commit");
      fd.append("questions", JSON.stringify(valid));
      fd.append("subjectId", importSubjectId);
      fd.append("folderId", importFolderId);
      const res = await fetch("/api/teacher/question-bank/import", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể nhập câu hỏi");
        return;
      }
      toast.success(`Đã nhập ${json.importedCount} câu hỏi vào Ngân hàng câu hỏi!`);
      setImportOpen(false);
      setImportFile(null);
      setImportedQuestions([]);
      router.refresh();
      // Fetch fresh list
      const listRes = await fetch("/api/teacher/question-bank");
      const listJson = await listRes.json();
      if (listRes.ok && Array.isArray(listJson.items)) {
        setItems(
          listJson.items.map((row: Record<string, unknown>) => ({
            ...row,
            subject_name: (row.subject as { name?: string } | null)?.name ?? null,
            grade_name: (row.grade as { name?: string } | null)?.name ?? null,
            folder_name: (row.folder as { name?: string } | null)?.name ?? null,
          }))
        );
      }
    } finally {
      setImporting(false);
    }
  };

  const examStatusLabels: Record<string, string> = {
    draft: "Bản nháp",
    published: "Đã xuất bản",
    archived: "Đã lưu trữ",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ngân hàng câu hỏi</h1>
          <p className="text-sm text-muted-foreground">
            Sắp xếp câu hỏi dùng lại theo môn học, chương, chủ đề và độ khó, rồi tạo đề thi trong vài giây.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setFolderOpen(true)}>
            <FolderPlus className="h-4 w-4" />
            Thư mục mới
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <FileUp className="h-4 w-4" />
            Nhập Word / PDF
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" />
            Xuất CSV
          </Button>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Tạo câu hỏi
          </Button>
        </div>
      </div>

      {/* Folder Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFolderFilter("all")}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            folderFilter === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card hover:bg-secondary"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Tất cả câu hỏi ({items.length})
        </button>
        {folders.map((fld) => (
          <button
            key={fld.id}
            type="button"
            onClick={() => setFolderFilter(fld.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              folderFilter === fld.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card hover:bg-secondary"
            }`}
          >
            <Folder className="h-3.5 w-3.5" />
            {fld.name} ({items.filter((i) => i.folder_id === fld.id).length})
          </button>
        ))}
        <button
          type="button"
          onClick={() => setFavoritesOnly((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            favoritesOnly
              ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
              : "border-border bg-card hover:bg-secondary"
          }`}
        >
          <Star className="h-3.5 w-3.5" />
          Yêu thích ({items.filter((i) => i.is_favorite).length})
        </button>
      </div>

      {/* Filters */}
      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Tìm theo nội dung câu hỏi, chủ đề, chương hoặc thẻ..."
        />
        <div className="w-full sm:w-36">
          <Select value={subjectFilter} onValueChange={setSubjectFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Môn học" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả môn học</SelectItem>
              {subjects.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full sm:w-36">
          <Select value={gradeFilter} onValueChange={setGradeFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Khối lớp" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả khối lớp</SelectItem>
              {grades.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {chapters.length > 0 ? (
          <div className="w-full sm:w-36">
            <Select value={chapterFilter} onValueChange={setChapterFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Chương" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả chương</SelectItem>
                {chapters.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="w-full sm:w-36">
          <Select value={difficultyFilter} onValueChange={setDifficultyFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Độ khó" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả độ khó</SelectItem>
              {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full sm:w-40">
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Loại câu hỏi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả loại câu hỏi</SelectItem>
              {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </FilterBar>

      {/* Bulk Selection Bar */}
      {selectedIds.length > 0 ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckSquare className="h-4 w-4 text-primary" />
              <span>Đã chọn {selectedIds.length} câu hỏi</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setSelectedIds([])}>
                Bỏ chọn
              </Button>
              <Button size="sm" variant="outline" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5" />
                Xuất mục đã chọn
              </Button>
              <Button
                size="sm"
                onClick={() => setAddToExamOpen(true)}
                disabled={exams.length === 0}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Thêm vào đề thi
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Questions List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Chưa có câu hỏi nào trong ngân hàng"
          description="Tạo câu hỏi thủ công với công thức toán học trực quan hoặc nhập trực tiếp từ Word, PDF hoặc hình ảnh."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <FileUp className="h-4 w-4" />
                Nhập tài liệu
              </Button>
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Tạo câu hỏi
              </Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedIds.length === filtered.length && filtered.length > 0}
                onChange={toggleSelectAllFiltered}
                className="h-4 w-4 accent-primary"
              />
              Chọn tất cả ({filtered.length})
            </label>
            <span>Nhấn vào tiêu đề câu hỏi để xem chi tiết đầy đủ và lịch sử chỉnh sửa</span>
          </div>

          {filtered.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <Card
                key={item.id}
                className={`transition-colors ${
                  isSelected ? "border-primary bg-primary/5" : "hover:border-primary/40"
                }`}
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelected(item.id)}
                      className="mt-1 h-4 w-4 shrink-0 accent-primary"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="default">
                          {QUESTION_TYPE_LABELS[item.question_type]}
                        </Badge>
                        <Badge
                          variant={
                            item.difficulty === "easy"
                              ? "success"
                              : item.difficulty === "hard" || item.difficulty === "expert"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {DIFFICULTY_LABELS[item.difficulty] ?? item.difficulty}
                        </Badge>
                        <Badge variant="secondary">{item.points} điểm</Badge>
                        {item.subject_name ? (
                          <Badge variant="outline">{item.subject_name}</Badge>
                        ) : null}
                        {item.grade_name ? (
                          <Badge variant="outline">{item.grade_name}</Badge>
                        ) : null}
                        {item.chapter ? (
                          <Badge variant="outline">{item.chapter}</Badge>
                        ) : null}
                        {item.topic ? (
                          <Badge variant="outline">{item.topic}</Badge>
                        ) : null}
                      </div>

                      <Link
                        href={`/teacher/question-bank/${item.id}`}
                        className="block text-sm font-medium text-foreground hover:text-primary transition-colors line-clamp-2"
                      >
                        {item.prompt_text}
                      </Link>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        {item.folder_name ? <span>Thư mục: {item.folder_name}</span> : null}
                        {item.tags?.length ? (
                          <span>Thẻ: {item.tags.join(", ")}</span>
                        ) : null}
                        <span>Cập nhật {formatDateTime(item.updated_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleToggleFavorite(item)}
                      aria-label="Đánh dấu yêu thích"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          item.is_favorite ? "fill-rose-500 text-rose-500" : "text-muted-foreground"
                        }`}
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setPreviewItem(item)}
                      aria-label="Xem trước câu hỏi"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditModal(item)}
                      aria-label="Chỉnh sửa câu hỏi"
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teacher/question-bank/${item.id}`}>Chi tiết</Link>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(item)}
                      aria-label="Xóa câu hỏi"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Question Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Chỉnh sửa câu hỏi" : "Tạo câu hỏi mới"}</DialogTitle>
            <DialogDescription>
              Hỗ trợ định dạng văn bản phong phú, công thức toán KaTeX ($x^2$), bảng biểu và lời giải thích.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveQuestion} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Loại câu hỏi</Label>
                <Select
                  value={form.question_type}
                  onValueChange={(v) =>
                    setForm((prev) => ({
                      ...prev,
                      question_type: v as QuestionType,
                      options:
                        v === "true_false"
                          ? [
                              { label: "Đúng", content_text: "Đúng", match_target: "", is_correct: true },
                              { label: "Sai", content_text: "Sai", match_target: "", is_correct: false },
                            ]
                          : v === "single_choice" || v === "multiple_choice"
                            ? prev.options.length >= 2
                              ? prev.options
                              : defaultFormState().options
                            : [],
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Độ khó</Label>
                <Select
                  value={form.difficulty}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, difficulty: v as DifficultyLevel }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Điểm</Label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={form.points}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, points: Number(e.target.value) || 1 }))
                  }
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Môn học</Label>
                <Select
                  value={form.subjectId}
                  onValueChange={(v) => setForm((prev) => ({ ...prev, subjectId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Môn học" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Chưa chọn</SelectItem>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Khối lớp</Label>
                <Select
                  value={form.gradeId}
                  onValueChange={(v) => setForm((prev) => ({ ...prev, gradeId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Khối lớp" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Chưa chọn</SelectItem>
                    {grades.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Thư mục</Label>
                <Select
                  value={form.folderId}
                  onValueChange={(v) => setForm((prev) => ({ ...prev, folderId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Thư mục" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Chưa phân loại</SelectItem>
                    {folders.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Chương</Label>
                <Input
                  placeholder="vd: Chương 1: Nguyên hàm & Tích phân"
                  value={form.chapter}
                  onChange={(e) => setForm((prev) => ({ ...prev, chapter: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Chủ đề</Label>
                <Input
                  placeholder="vd: Tích phân xác định"
                  value={form.topic}
                  onChange={(e) => setForm((prev) => ({ ...prev, topic: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Thẻ (phân cách bằng dấu phẩy)</Label>
                <Input
                  placeholder="giai-tich, giua-ky"
                  value={form.tagsText}
                  onChange={(e) => setForm((prev) => ({ ...prev, tagsText: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Nội dung câu hỏi</Label>
              <RichTextEditor
                value={form.prompt_json}
                onChange={(doc, plain) =>
                  setForm((prev) => ({ ...prev, prompt_json: doc, prompt_text: plain }))
                }
              />
            </div>

            {(form.question_type === "single_choice" ||
              form.question_type === "multiple_choice" ||
              form.question_type === "true_false") && (
              <div className="space-y-2">
                <Label>Các phương án trả lời (nhấn chữ cái để chọn đáp án đúng)</Label>
                {form.options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          options: prev.options.map((o, oi) =>
                            prev.question_type === "multiple_choice"
                              ? oi === idx
                                ? { ...o, is_correct: !o.is_correct }
                                : o
                              : { ...o, is_correct: oi === idx }
                          ),
                        }))
                      }
                      className={`h-8 w-8 shrink-0 rounded-lg border text-xs font-bold cursor-pointer ${
                        opt.is_correct
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-border bg-muted"
                      }`}
                    >
                      {opt.label}
                    </button>
                    <Input
                      value={opt.content_text}
                      disabled={form.question_type === "true_false"}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          options: prev.options.map((o, oi) =>
                            oi === idx ? { ...o, content_text: e.target.value } : o
                          ),
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            {form.question_type === "fill_in_blank" && (
              <div className="space-y-1.5">
                <Label>Đáp án được chấp nhận (phân cách bằng dấu phẩy)</Label>
                <Input
                  value={form.acceptedAnswersText}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, acceptedAnswersText: e.target.value }))
                  }
                />
              </div>
            )}

            {(form.question_type === "short_answer" ||
              form.question_type === "essay" ||
              form.question_type === "file_upload") && (
              <div className="space-y-1.5">
                <Label>Đáp án mẫu / Thang điểm chấm</Label>
                <Textarea
                  value={form.sampleAnswer}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, sampleAnswer: e.target.value }))
                  }
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Giải thích đáp án (tùy chọn)</Label>
              <RichTextEditor
                compact
                value={form.explanation_json ?? makeDoc("")}
                onChange={(doc) =>
                  setForm((prev) => ({ ...prev, explanation_json: doc }))
                }
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Lưu câu hỏi
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview Modal */}
      <Dialog open={Boolean(previewItem)} onOpenChange={(o) => !o && setPreviewItem(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Xem trước câu hỏi</DialogTitle>
            <DialogDescription>
              {previewItem ? QUESTION_TYPE_LABELS[previewItem.question_type] : ""} •{" "}
              {previewItem?.points} điểm
            </DialogDescription>
          </DialogHeader>
          {previewItem ? (
            <div className="space-y-4">
              <RichTextRenderer
                doc={previewItem.prompt_json}
                fallbackText={previewItem.prompt_text}
                className="text-sm"
              />
              {Array.isArray(previewItem.options_json) && previewItem.options_json.length > 0 ? (
                <div className="space-y-2">
                  {previewItem.options_json.map((opt, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl border px-3 py-2 text-sm ${
                        opt.is_correct
                          ? "border-emerald-500/40 bg-emerald-500/10 font-medium"
                          : "border-border"
                      }`}
                    >
                      <strong className="mr-2 font-mono text-xs">{opt.label}.</strong>
                      {opt.content_text}
                    </div>
                  ))}
                </div>
              ) : null}
              {previewItem.explanation_json ? (
                <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
                  <p className="font-semibold mb-1">Giải thích</p>
                  <RichTextRenderer doc={previewItem.explanation_json} />
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* New Folder Dialog */}
      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tạo thư mục chủ đề</DialogTitle>
            <DialogDescription>
              Nhóm các câu hỏi theo học kỳ, chuyên đề hoặc môn học.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateFolder} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="folder-name">Tên thư mục</Label>
              <Input
                id="folder-name"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="vd: Giải tích lớp 12"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="folder-color">Màu nhấn</Label>
              <Input
                id="folder-color"
                type="color"
                value={folderColor}
                onChange={(e) => setFolderColor(e.target.value)}
                className="h-10 w-20 p-1"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFolderOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={creatingFolder}>
                Tạo thư mục
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add to Exam Dialog */}
      <Dialog open={addToExamOpen} onOpenChange={setAddToExamOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Thêm câu hỏi đã chọn vào đề thi</DialogTitle>
            <DialogDescription>
              Thêm {selectedIds.length} câu hỏi đã chọn vào một trong các đề thi của bạn. Các đề đã khóa sẽ tự động tạo một phiên bản nháp mới.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Đề thi đích</Label>
            <Select value={targetExamId} onValueChange={setTargetExamId}>
              <SelectTrigger>
                <SelectValue placeholder="Chọn một đề thi" />
              </SelectTrigger>
              <SelectContent>
                {exams.map((ex) => (
                  <SelectItem key={ex.id} value={ex.id}>
                    {ex.title} ({examStatusLabels[ex.status] ?? ex.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddToExamOpen(false)}>
              Hủy
            </Button>
            <Button onClick={handleAddToExam} disabled={addingToExam || !targetExamId}>
              {addingToExam ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Thêm câu hỏi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Document Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nhập câu hỏi từ Word, PDF hoặc hình ảnh</DialogTitle>
            <DialogDescription>
              Tải lên tệp DOCX/PDF/hình ảnh để trích xuất câu hỏi có cấu trúc trực tiếp vào ngân hàng của bạn.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <FileUploader
              selectedFile={importFile}
              onFileSelect={setImportFile}
              disabled={importing}
            />
            <Button
              type="button"
              disabled={!importFile || importing}
              onClick={handleParseImportFile}
            >
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              Trích xuất tệp
            </Button>

            {importNotice ? (
              <p className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
                {importNotice}
              </p>
            ) : null}

            {importedQuestions.length > 0 ? (
              <div className="space-y-3 border-t border-border pt-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Gán môn học</Label>
                    <Select value={importSubjectId} onValueChange={setImportSubjectId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Chưa chọn</SelectItem>
                        {subjects.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Gán thư mục</Label>
                    <Select value={importFolderId} onValueChange={setImportFolderId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Chưa phân loại</SelectItem>
                        {folders.map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {importedQuestions.map((q, idx) => (
                  <div key={idx} className="space-y-2 rounded-xl border border-border p-3">
                    <Badge>Câu {idx + 1}</Badge>
                    <Textarea
                      value={q.prompt_text}
                      onChange={(e) =>
                        setImportedQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, prompt_text: e.target.value } : item
                          )
                        )
                      }
                    />
                    <div className="flex flex-wrap gap-2">
                      {q.options.map((option, optionIndex) => (
                        <button
                          key={optionIndex}
                          type="button"
                          aria-pressed={option.is_correct}
                          onClick={() => setImportedQuestions((prev) => prev.map((item, i) =>
                            i === idx ? {
                              ...item,
                              options: item.options.map((opt, oi) => ({
                                ...opt,
                                is_correct: item.question_type === "multiple_choice"
                                  ? oi === optionIndex ? !opt.is_correct : opt.is_correct
                                  : oi === optionIndex && !opt.is_correct,
                              })),
                            } : item))}
                          className={`rounded-md border px-2 py-1 text-xs ${option.is_correct
                            ? "border-blue-400 bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100"
                            : "border-border"}`}
                        >
                          {option.is_correct ? "✓ " : ""}{option.label}. {option.content_text}
                        </button>
                      ))}
                    </div>
                    {q.warnings?.map((warning) => (
                      <p key={warning} className="text-xs text-amber-700 dark:text-amber-300">{warning}</p>
                    ))}
                    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                      <p className="text-xs font-semibold">Giải thích</p>
                      <RichTextEditor
                        compact
                        value={q.explanation_json ?? makeDoc("")}
                        onChange={(doc) => setImportedQuestions((prev) => prev.map((item, i) =>
                          i === idx ? { ...item, explanation_json: doc } : item))}
                      />
                    </div>
                  </div>
                ))}

                <Button onClick={handleCommitImport} disabled={importing} className="w-full">
                  Lưu {importedQuestions.length} câu hỏi vào ngân hàng
                </Button>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Xóa câu hỏi khỏi ngân hàng?"
        description="Thao tác này sẽ xóa vĩnh viễn câu hỏi và lịch sử chỉnh sửa của nó khỏi Ngân hàng câu hỏi."
        confirmLabel="Xóa"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
