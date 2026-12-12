"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Play,
  Plus,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils/cn";
import type { SidebarVisibility } from "@/lib/navigation/mode";

export interface TeacherClassGroupOption {
  id: string;
  name: string;
  memberIds: string[];
}

export interface TeacherClassStudentOption {
  id: string;
  fullName: string;
  email: string;
}

export interface TeacherAssignmentRow {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  folderName: string | null;
  assignmentKind: string;
  assignmentMode: string;
  status: string;
  startsAt: string | null;
  dueAt: string | null;
  durationMinutes: number;
  isTimed: boolean;
  maxAttempts: number;
  scoringMethod: string;
  audienceMode: "all_class" | "selected_groups" | "selected_students";
  targetGroupIds: string[];
  targetStudentIds: string[];
  passwordEnabled: boolean;
  preventAnswerReview: boolean;
  studentResultPermission: string;
  resultReleaseMode: string;
  resultVisibility: string;
  fullscreenMonitoring: boolean;
  createdAt: string;
  questionCount: number;
  maxScoreLabel: string;
  submittedCount: number;
  assignedCount: number;
}

interface TeacherDraftSummary {
  id: string;
  title: string | null;
  creationMode: string;
  updatedAt: string;
}

type SortKey = "newest" | "oldest" | "title_asc" | "title_desc" | "due_soon";

const MODE_LABELS: Record<string, string> = {
  interactive_import: "Trắc nghiệm tách câu",
  interactive: "Trắc nghiệm tương tác",
  interactive_manual: "Tạo câu hỏi thủ công",
  original_document: "Giao bài bằng file gốc",
  mixed: "Trắc nghiệm & Tự luận",
};

const SCORING_LABELS: Record<string, string> = {
  highest: "Điểm cao nhất",
  latest: "Lần mới nhất",
  first: "Lần đầu tiên",
  average: "Trung bình các lần",
};

const PERMISSION_LABELS: Record<string, string> = {
  none: "Không xem kết quả",
  score_only: "Chỉ xem điểm",
  score_and_answers: "Xem điểm và đáp án",
  score_answers_and_explanations: "Xem điểm, đáp án & giải thích",
};

function formatVietnameseShortDate(iso: string | null): string {
  if (!iso) return "Không giới hạn";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${day} tháng ${month}`;
}

function formatVietnameseDateTime(iso: string | null): string {
  if (!iso) return "Không đặt";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ModeIcon({ mode }: { mode: string }) {
  if (mode === "original_document") {
    return <FileText className="h-4 w-4 text-[#2188db]" />;
  }
  if (mode === "interactive_manual") {
    return <PenTool className="h-4 w-4 text-[#2188db]" />;
  }
  return <FileCheck className="h-4 w-4 text-[#2188db]" />;
}

export function ClassAssignmentsClient({
  classCode,
  className,
  assignments: initialAssignments,
  initialFolders,
  studyGroups,
  students,
  drafts,
  initialSelectedId,
}: {
  classId: string;
  classCode: string;
  className: string;
  assignments: TeacherAssignmentRow[];
  initialFolders: string[];
  studyGroups: TeacherClassGroupOption[];
  students: TeacherClassStudentOption[];
  drafts: TeacherDraftSummary[];
  initialSelectedId: string | null;
}) {
  const router = useRouter();
  const [assignments, setAssignments] = useState<TeacherAssignmentRow[]>(initialAssignments);
  const [folders, setFolders] = useState<string[]>(initialFolders);
  const [folderVisibility, setFolderVisibility] =
    useState<SidebarVisibility>("expanded");
  const [activeFolder, setActiveFolder] = useState<string>("__all__");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  // Dialog & async states
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [savingFolder, setSavingFolder] = useState(false);

  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTargetFolder, setMoveTargetFolder] = useState<string>("");
  const [moving, setMoving] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareAudience, setShareAudience] = useState<
    "all_class" | "selected_groups" | "selected_students"
  >("all_class");
  const [shareGroupIds, setShareGroupIds] = useState<string[]>([]);
  const [shareStudentIds, setShareStudentIds] = useState<string[]>([]);
  const [shareStudentSearch, setShareStudentSearch] = useState("");
  const [savingShare, setSavingShare] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [preparingEdit, setPreparingEdit] = useState(false);

  // Mobile drawers for Folder and Information Panel
  const [mobileFolderOpen, setMobileFolderOpen] = useState(false);
  const [mobileInfoOpen, setMobileInfoOpen] = useState(false);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = assignments.filter((a) => {
      if (activeFolder === "__unfoldered__") {
        if (a.folderName) return false;
      } else if (activeFolder !== "__all__") {
        if ((a.folderName ?? "").toLowerCase() !== activeFolder.toLowerCase()) {
          return false;
        }
      }
      if (q) {
        return (
          a.title.toLowerCase().includes(q) ||
          (MODE_LABELS[a.assignmentMode] ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "oldest") {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === "title_asc") return a.title.localeCompare(b.title, "vi");
      if (sortBy === "title_desc") return b.title.localeCompare(a.title, "vi");
      if (sortBy === "due_soon") {
        const da = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return list;
  }, [assignments, activeFolder, search, sortBy]);

  const selected = useMemo(
    () =>
      assignments.find((a) => a.id === selectedId) ??
      filteredAssignments[0] ??
      null,
    [assignments, filteredAssignments, selectedId]
  );

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unfoldered = 0;
    for (const a of assignments) {
      const fn = (a.folderName ?? "").trim();
      if (!fn) {
        unfoldered += 1;
      } else {
        const key = fn.toLowerCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return { counts, unfoldered };
  }, [assignments]);

  const handleCopyShareLink = async (assignment: TeacherAssignmentRow) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/student/classes/${classCode}/assignments?selected=${assignment.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Đã sao chép đường dẫn chia sẻ bài tập");
    } catch {
      toast.error("Không thể sao chép đường dẫn");
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    setSavingFolder(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classCode}/folders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo thư mục");
        return;
      }
      setFolders((prev) =>
        prev.some((f) => f.toLowerCase() === clean.toLowerCase())
          ? prev
          : [...prev, json.folder?.name ?? clean]
      );
      setActiveFolder(json.folder?.name ?? clean);
      setNewFolderName("");
      setFolderDialogOpen(false);
      toast.success("Đã tạo thư mục mới");
      router.refresh();
    } finally {
      setSavingFolder(false);
    }
  };

  const handleDeleteFolder = async (folderName: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classCode}/folders?name=${encodeURIComponent(folderName)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa thư mục");
      return;
    }
    setFolders((prev) => prev.filter((f) => f !== folderName));
    setAssignments((prev) =>
      prev.map((a) =>
        a.folderName?.toLowerCase() === folderName.toLowerCase()
          ? { ...a, folderName: null }
          : a
      )
    );
    if (activeFolder.toLowerCase() === folderName.toLowerCase()) {
      setActiveFolder("__all__");
    }
    toast.success("Đã xóa thư mục (bài tập được giữ lại ở Tất cả bài tập)");
    router.refresh();
  };

  const handleOpenMove = () => {
    if (!selected) return;
    setMoveTargetFolder(selected.folderName ?? "");
    setMoveOpen(true);
  };

  const handleConfirmMove = async () => {
    if (!selected) return;
    setMoving(true);
    try {
      const cleanFolder = moveTargetFolder.trim() || null;
      const res = await fetch(
        `/api/teacher/classes/${classCode}/assignments/${selected.id}/meta`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folderName: cleanFolder }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể di chuyển bài tập");
        return;
      }
      setAssignments((prev) =>
        prev.map((a) =>
          a.id === selected.id ? { ...a, folderName: cleanFolder } : a
        )
      );
      if (
        cleanFolder &&
        !folders.some((f) => f.toLowerCase() === cleanFolder.toLowerCase())
      ) {
        setFolders((prev) => [...prev, cleanFolder]);
      }
      setMoveOpen(false);
      toast.success(
        cleanFolder
          ? `Đã chuyển vào thư mục "${cleanFolder}"`
          : "Đã đưa bài tập ra khỏi thư mục"
      );
      router.refresh();
    } finally {
      setMoving(false);
    }
  };

  const handleOpenShare = () => {
    if (!selected) return;
    setShareAudience(selected.audienceMode);
    setShareGroupIds(selected.targetGroupIds);
    setShareStudentIds(selected.targetStudentIds);
    setShareStudentSearch("");
    setShareOpen(true);
  };

  const handleSaveShare = async () => {
    if (!selected) return;
    setSavingShare(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/assignments/${selected.id}/meta`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audienceMode: shareAudience,
            groupIds: shareGroupIds,
            studentIds: shareStudentIds,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể cập nhật đối tượng chia sẻ");
        return;
      }
      setShareOpen(false);
      toast.success("Đã cập nhật đối tượng được giao bài");
      router.refresh();
    } finally {
      setSavingShare(false);
    }
  };

  const handleEditAssignment = async () => {
    if (!selected || preparingEdit) return;
    setPreparingEdit(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/assignments/${selected.id}/edit-draft`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok || !json.href) {
        toast.error(json.error ?? "Không thể mở trình chỉnh sửa");
        return;
      }
      router.push(json.href);
    } finally {
      setPreparingEdit(false);
    }
  };

  const handleDeleteAssignment = async () => {
    if (!selected || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${classCode}/assignments/${selected.id}/meta`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể xóa bài tập");
        return;
      }
      const next = assignments.filter((a) => a.id !== selected.id);
      setAssignments(next);
      setSelectedId(next[0]?.id ?? null);
      setDeleteOpen(false);
      setMobileInfoOpen(false);
      toast.success(json.message ?? "Đã xử lý bài tập");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  const audienceSummaryLabel = (a: TeacherAssignmentRow) => {
    if (a.audienceMode === "all_class") return "Học sinh lớp";
    if (a.audienceMode === "selected_groups") {
      const names = a.targetGroupIds
        .map((id) => studyGroups.find((g) => g.id === id)?.name)
        .filter(Boolean);
      return names.length > 0 ? names.join(", ") : "Nhóm học tập";
    }
    return `${a.targetStudentIds.length} học sinh`;
  };

  const renderFolderTree = (closeOnPick = false) => (
    <div className="flex h-full flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-[#e2e4e8] px-3.5 py-2.5">
        <span className="text-[13px] font-semibold text-[#1e293b]">Thư mục</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFolderDialogOpen(true)}
            title="Tạo thư mục mới"
            className="rounded-[5px] p-1 text-[#2188db] hover:bg-[#f0f7fc]"
          >
            <FolderPlus className="h-4 w-4" />
          </button>
          {!closeOnPick ? (
            <button
              type="button"
              onClick={() => setFolderVisibility("hidden")}
              title="Ẩn cột thư mục"
              className="hidden rounded-[5px] p-1 text-[#858585] hover:bg-[#f1f5f9] lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex-1 space-y-0.5 overflow-y-auto ehub-scroll p-2">
        <button
          type="button"
          onClick={() => {
            setActiveFolder("__all__");
            if (closeOnPick) setMobileFolderOpen(false);
          }}
          className={cn(
            "flex w-full items-center justify-between rounded-[6px] px-2.5 py-2 text-left text-[13px] transition-colors",
            activeFolder === "__all__"
              ? "bg-[#f0f7fc] font-medium text-[#2188db]"
              : "text-[#334155] hover:bg-[#f8fafc]"
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span className="truncate">Tất cả bài tập</span>
          </span>
          <span className="text-[11.5px] text-[#858585]">{assignments.length}</span>
        </button>

        {folders.map((folderName) => {
          const isActive =
            activeFolder.toLowerCase() === folderName.toLowerCase();
          const count = folderCounts.counts.get(folderName.toLowerCase()) ?? 0;
          return (
            <div
              key={folderName}
              className={cn(
                "group flex items-center justify-between rounded-[6px] px-2.5 py-2 text-[13px] transition-colors",
                isActive
                  ? "bg-[#f0f7fc] font-medium text-[#2188db]"
                  : "text-[#334155] hover:bg-[#f8fafc]"
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveFolder(folderName);
                  if (closeOnPick) setMobileFolderOpen(false);
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <Folder className="h-4 w-4 shrink-0" />
                <span className="truncate">{folderName}</span>
              </button>
              <div className="flex items-center gap-1">
                <span className="text-[11.5px] text-[#858585]">{count}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(folderName)}
                  title="Xóa thư mục"
                  className="hidden rounded p-0.5 text-[#858585] hover:text-[#f44336] group-hover:inline-flex"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}

        {folderCounts.unfoldered > 0 && folders.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setActiveFolder("__unfoldered__");
              if (closeOnPick) setMobileFolderOpen(false);
            }}
            className={cn(
              "flex w-full items-center justify-between rounded-[6px] px-2.5 py-2 text-left text-[13px] transition-colors",
              activeFolder === "__unfoldered__"
                ? "bg-[#f0f7fc] font-medium text-[#2188db]"
                : "text-[#64748b] hover:bg-[#f8fafc]"
            )}
          >
            <span className="truncate">Chưa phân loại</span>
            <span className="text-[11.5px] text-[#858585]">
              {folderCounts.unfoldered}
            </span>
          </button>
        ) : null}

        {drafts.length > 0 ? (
          <div className="mt-4 border-t border-[#e2e4e8] pt-3">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[#858585]">
              Bản nháp đang tạo ({drafts.length})
            </p>
            {drafts.slice(0, 5).map((d) => {
              const href =
                d.creationMode === "original_document"
                  ? `/teacher/classes/${classCode}/assignments/create/${d.id}/document-review`
                  : d.creationMode === "interactive_manual"
                    ? `/teacher/classes/${classCode}/assignments/create/manual?draftId=${d.id}`
                    : `/teacher/classes/${classCode}/assignments/create/${d.id}/review`;
              return (
                <Link
                  key={d.id}
                  href={href}
                  className="block truncate rounded-[6px] px-2.5 py-1.5 text-[12.5px] text-[#475569] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                >
                  {d.title || "Bản nháp chưa đặt tên"}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );

  const renderInformationPanel = (item: TeacherAssignmentRow) => {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/student/classes/${classCode}/assignments?selected=${item.id}`
        : `/student/classes/${classCode}/assignments?selected=${item.id}`;

    return (
      <div className="flex h-full flex-col bg-white">
        <div className="border-b border-[#e2e4e8] px-4 py-3.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[15px] font-semibold leading-snug text-[#1e293b]">
              {item.title}
            </h3>
            <span
              className={cn(
                "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium",
                item.status === "published"
                  ? "bg-[#e3f1fc] text-[#2188db]"
                  : "bg-[#f1f5f9] text-[#64748b]"
              )}
            >
              {item.status === "published"
                ? "Đang mở"
                : item.status === "closed"
                  ? "Đã đóng"
                  : "Nháp"}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto ehub-scroll">
          {/* Sharing Block */}
          <div className="space-y-2.5 border-b border-[#e2e4e8] px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-[#1e293b]">
                Chia sẻ bài tập
              </span>
              <button
                type="button"
                onClick={handleOpenShare}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2188db] hover:underline"
              >
                <Share2 className="h-3 w-3" />
                Thay đổi
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <span className="text-[#858585]">Chia sẻ cho:</span>
              <span className="truncate font-medium text-[#1e293b]">
                {audienceSummaryLabel(item)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Input
                readOnly
                value={shareUrl}
                aria-label="Liên kết bài tập"
                className="h-8 rounded-[5px] border-[#e2e4e8] bg-[#f8fafc] px-2 text-[11.5px] text-[#475569]"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleCopyShareLink(item)}
                className="h-8 shrink-0 rounded-[5px] border-[#e2e4e8] px-2.5 text-[12px]"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
          </div>

          {/* Core Metadata Table */}
          <div className="border-b border-[#e2e4e8] px-4 py-3.5">
            <dl className="space-y-2 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Số lần làm bài</dt>
                <dd className="font-medium text-[#1e293b]">
                  {item.maxAttempts >= 999 ? "Không giới hạn" : item.maxAttempts}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Lấy điểm</dt>
                <dd className="font-medium text-[#1e293b]">
                  {SCORING_LABELS[item.scoringMethod] ?? item.scoringMethod}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Loại</dt>
                <dd className="font-medium text-[#1e293b]">
                  {MODE_LABELS[item.assignmentMode] ?? item.assignmentMode}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#858585]">Ngày tạo</dt>
                <dd className="font-medium text-[#1e293b]">
                  {formatVietnameseShortDate(item.createdAt)}
                </dd>
              </div>
            </dl>

            {detailsExpanded ? (
              <dl className="mt-3 space-y-2 border-t border-[#f1f5f9] pt-3 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Thời lượng</dt>
                  <dd className="font-medium text-[#1e293b]">
                    {item.isTimed ? `${item.durationMinutes} phút` : "Không giới hạn"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Bắt đầu</dt>
                  <dd className="font-medium text-[#1e293b]">
                    {formatVietnameseDateTime(item.startsAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Hạn nộp</dt>
                  <dd className="font-medium text-[#1e293b]">
                    {formatVietnameseDateTime(item.dueAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Số câu / Điểm</dt>
                  <dd className="font-medium text-[#1e293b]">
                    {item.questionCount} câu • {item.maxScoreLabel} đ
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Quyền xem kết quả</dt>
                  <dd className="text-right font-medium text-[#1e293b]">
                    {PERMISSION_LABELS[item.studentResultPermission] ??
                      item.studentResultPermission}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Mật khẩu</dt>
                  <dd className="font-medium text-[#1e293b]">
                    {item.passwordEnabled ? "Có yêu cầu" : "Không"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#858585]">Giám sát rời màn hình</dt>
                  <dd className="font-medium text-[#1e293b]">
                    {item.fullscreenMonitoring ? "Bật" : "Tắt"}
                  </dd>
                </div>
              </dl>
            ) : null}

            <button
              type="button"
              onClick={() => setDetailsExpanded((prev) => !prev)}
              aria-label={detailsExpanded ? "Thu gọn thông tin" : "Mở rộng thông tin"}
              className="mt-2.5 flex w-full items-center justify-center rounded-[5px] py-1 text-[#858585] hover:bg-[#f8fafc] hover:text-[#2188db]"
            >
              {detailsExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* 7 Functional Actions */}
          <div className="space-y-1 p-3">
            <Link
              href={`/teacher/classes/${classCode}/assignments/${item.id}?tab=exam&preview=1`}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13px] font-medium text-[#334155] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db]"
            >
              <Play className="h-4 w-4 text-[#2188db]" />
              <span>Làm thử</span>
            </Link>

            <Link
              href={`/teacher/classes/${classCode}/assignments/${item.id}`}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13px] font-medium text-[#334155] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db]"
            >
              <ExternalLink className="h-4 w-4 text-[#2188db]" />
              <span>Chi tiết</span>
            </Link>

            <button
              type="button"
              onClick={handleOpenMove}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[13px] font-medium text-[#334155] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db]"
            >
              <FolderInput className="h-4 w-4 text-[#64748b]" />
              <span>Di chuyển</span>
            </button>

            <button
              type="button"
              onClick={handleEditAssignment}
              disabled={preparingEdit}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[13px] font-medium text-[#334155] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db] disabled:opacity-50"
            >
              {preparingEdit ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#2188db]" />
              ) : (
                <Edit3 className="h-4 w-4 text-[#64748b]" />
              )}
              <span>Chỉnh sửa</span>
            </button>

            <a
              href={`/api/teacher/classes/${classCode}/assignments/${item.id}/export`}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13px] font-medium text-[#334155] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db]"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#64748b]" />
              <span>Xuất dữ liệu</span>
            </a>

            <a
              href={`/api/teacher/classes/${classCode}/assignments/${item.id}/download`}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13px] font-medium text-[#334155] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db]"
            >
              <Download className="h-4 w-4 text-[#64748b]" />
              <span>Tải về</span>
            </a>

            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[13px] font-medium text-[#f44336] transition-colors hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Xóa</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Page Header (56px) */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#e2e4e8] px-4">
        <div className="flex items-center gap-2.5">
          {folderVisibility === "hidden" ? (
            <button
              type="button"
              onClick={() => setFolderVisibility("expanded")}
              title="Hiện cột thư mục"
              className="hidden items-center gap-1.5 rounded-[6px] border border-[#e2e4e8] px-2.5 py-1 text-[12px] font-medium text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db] lg:inline-flex"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
              <span>Thư mục</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setMobileFolderOpen(true)}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#e2e4e8] px-2.5 py-1 text-[12px] font-medium text-[#334155] lg:hidden"
          >
            <Folder className="h-3.5 w-3.5" />
            <span>Thư mục</span>
          </button>

          <h1 className="text-[16px] font-semibold text-[#1e293b]">
            Bài tập
          </h1>
          <span className="hidden text-[12px] text-[#858585] sm:inline">
            • {className} ({filteredAssignments.length})
          </span>
        </div>

        <Button
          asChild
          className="h-8 rounded-[6px] bg-[#2188db] px-3 text-[12.5px] font-medium text-white hover:bg-[#2563eb] sm:hidden"
        >
          <Link href={`/teacher/classes/${classCode}/assignments/create`}>
            <Plus className="h-3.5 w-3.5" />
            Tạo bài tập
          </Link>
        </Button>
      </div>

      {/* Main 3-Pane Split Workspace (Folder Sidebar | List | Information Panel) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Folder Sidebar — strictly expanded (216px) or hidden (0px) */}
        {folderVisibility === "expanded" ? (
          <aside className="hidden h-full w-[216px] shrink-0 border-r border-[#e2e4e8] lg:block">
            {renderFolderTree(false)}
          </aside>
        ) : null}

        {/* Center Assignment List Column */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
          {/* Toolbar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e2e4e8] px-4 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="relative min-w-0 flex-1 max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#858585]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm kiếm bài tập..."
                  className="h-8 rounded-[6px] border-[#e2e4e8] pl-8 text-[13px]"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sắp xếp bài tập"
                className="h-8 rounded-[6px] border border-[#e2e4e8] bg-white px-2.5 text-[12.5px] text-[#334155] focus:border-[#2188db] focus:outline-none"
              >
                <option value="newest">Mới nhất</option>
                <option value="oldest">Cũ nhất</option>
                <option value="title_asc">Tên A → Z</option>
                <option value="title_desc">Tên Z → A</option>
                <option value="due_soon">Hạn nộp gần nhất</option>
              </select>
            </div>

            <Button
              asChild
              className="hidden h-8 shrink-0 rounded-[6px] bg-[#2188db] px-3.5 text-[13px] font-medium text-white hover:bg-[#2563eb] sm:inline-flex"
            >
              <Link href={`/teacher/classes/${classCode}/assignments/create`}>
                <Plus className="h-4 w-4" />
                Tạo bài tập
              </Link>
            </Button>
          </div>

          {/* Compact Assignment Rows */}
          <div className="flex-1 overflow-y-auto ehub-scroll divide-y divide-[#e2e4e8]">
            {filteredAssignments.length === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center px-6 text-center">
                <FileText className="h-9 w-9 text-[#cbd5e1]" />
                <p className="mt-2.5 text-[14px] font-medium text-[#1e293b]">
                  Chưa có bài tập nào
                </p>
                <p className="mt-1 text-[12.5px] text-[#858585]">
                  Nhấn &ldquo;+ Tạo bài tập&rdquo; để tách đề từ file, soạn thủ công hoặc giao file gốc.
                </p>
                <Button
                  asChild
                  size="sm"
                  className="mt-3 rounded-[6px] bg-[#2188db] hover:bg-[#2563eb]"
                >
                  <Link href={`/teacher/classes/${classCode}/assignments/create`}>
                    <Plus className="h-3.5 w-3.5" />
                    Tạo bài tập
                  </Link>
                </Button>
              </div>
            ) : (
              filteredAssignments.map((item) => {
                const isSelected = selected?.id === item.id;
                const pct =
                  item.assignedCount > 0
                    ? Math.min(
                        100,
                        Math.round((item.submittedCount / item.assignedCount) * 100)
                      )
                    : 0;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        setMobileInfoOpen(true);
                      }
                    }}
                    className={cn(
                      "flex min-h-[70px] w-full items-start gap-3 px-4 py-3 text-left transition-colors",
                      isSelected ? "bg-[#e3f1fc]" : "bg-white hover:bg-[#f8fafc]"
                    )}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[#f0f7fc]">
                      <ModeIcon mode={item.assignmentMode} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[14px] font-medium text-[#1e293b]">
                          {item.title}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.assignmentKind === "exam" ? (
                            <span className="rounded bg-[#f0f7fc] px-1.5 py-0.5 text-[10.5px] font-medium text-[#2188db]">
                              Kiểm tra
                            </span>
                          ) : null}
                          {item.status !== "published" ? (
                            <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[10.5px] font-medium text-[#64748b]">
                              {item.status === "closed" ? "Đã đóng" : "Bản nháp"}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Completion progress bar */}
                      <div className="h-[3.5px] w-full overflow-hidden rounded-full bg-[#d5d7db]">
                        <div
                          className="h-full rounded-full bg-[#2188db] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="truncate text-[#858585]">
                          {MODE_LABELS[item.assignmentMode] ?? item.assignmentMode}
                          {item.folderName ? ` • ${item.folderName}` : ""}
                        </span>
                        <span className="shrink-0 font-medium text-[#475569]">
                          {item.submittedCount}/{item.assignedCount} đã làm
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Desktop Teacher Information Panel (304px) */}
        <aside className="hidden h-full w-[304px] shrink-0 border-l border-[#e2e4e8] lg:block">
          {selected ? (
            renderInformationPanel(selected)
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-[13px] text-[#858585]">
              Chọn một bài tập để xem thông tin chi tiết và thao tác.
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Folder Drawer */}
      <Dialog open={mobileFolderOpen} onOpenChange={setMobileFolderOpen}>
        <DialogContent className="h-[80vh] max-w-sm overflow-hidden rounded-[6px] border-[#e2e4e8] bg-white p-0">
          <DialogTitle className="sr-only">Thư mục bài tập</DialogTitle>
          {renderFolderTree(true)}
        </DialogContent>
      </Dialog>

      {/* Mobile Information Drawer */}
      <Dialog open={mobileInfoOpen && Boolean(selected)} onOpenChange={setMobileInfoOpen}>
        <DialogContent className="h-[85vh] max-w-md overflow-hidden rounded-[6px] border-[#e2e4e8] bg-white p-0 lg:hidden">
          <DialogTitle className="sr-only">Thông tin bài tập</DialogTitle>
          {selected ? renderInformationPanel(selected) : null}
        </DialogContent>
      </Dialog>

      {/* Create Folder Dialog */}
      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent className="max-w-sm rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">Tạo thư mục bài tập</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateFolder} className="space-y-4">
            <Input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Ví dụ: Reading, Đề thi thử..."
              className="rounded-[6px] border-[#e2e4e8]"
              autoFocus
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFolderDialogOpen(false)}
                className="rounded-[6px]"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={savingFolder || !newFolderName.trim()}
                className="rounded-[6px] bg-[#2188db]"
              >
                {savingFolder ? "Đang tạo..." : "Tạo thư mục"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Move Assignment Folder Dialog */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="max-w-sm rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">Di chuyển bài tập</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Chọn thư mục đích hoặc nhập tên thư mục mới cho &ldquo;{selected?.title}&rdquo;.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-[6px] border border-[#e2e4e8] p-1.5">
              <button
                type="button"
                onClick={() => setMoveTargetFolder("")}
                className={cn(
                  "flex w-full items-center rounded-[5px] px-2.5 py-1.5 text-left text-[13px]",
                  moveTargetFolder === ""
                    ? "bg-[#e3f1fc] font-medium text-[#2188db]"
                    : "hover:bg-[#f8fafc]"
                )}
              >
                Không thuộc thư mục (Mặc định)
              </button>
              {folders.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setMoveTargetFolder(f)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[13px]",
                    moveTargetFolder.toLowerCase() === f.toLowerCase()
                      ? "bg-[#e3f1fc] font-medium text-[#2188db]"
                      : "hover:bg-[#f8fafc]"
                  )}
                >
                  <Folder className="h-3.5 w-3.5" />
                  <span className="truncate">{f}</span>
                </button>
              ))}
            </div>

            <Input
              value={moveTargetFolder}
              onChange={(e) => setMoveTargetFolder(e.target.value)}
              placeholder="Hoặc nhập tên thư mục mới..."
              className="rounded-[6px] border-[#e2e4e8] text-[13px]"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMoveOpen(false)}
              className="rounded-[6px]"
            >
              Hủy
            </Button>
            <Button
              type="button"
              onClick={handleConfirmMove}
              disabled={moving}
              className="rounded-[6px] bg-[#2188db]"
            >
              {moving ? "Đang lưu..." : "Di chuyển"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Audience Share Dialog */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="max-w-md rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">
              Đối tượng làm bài
            </DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Chọn toàn bộ lớp, theo nhóm học tập hoặc học sinh cụ thể.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["all_class", "Cả lớp"],
                  ["selected_groups", "Nhóm học tập"],
                  ["selected_students", "Học sinh"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setShareAudience(val)}
                  className={cn(
                    "rounded-[6px] border px-2.5 py-2 text-[12.5px] font-medium transition-colors",
                    shareAudience === val
                      ? "border-[#2188db] bg-[#e3f1fc] text-[#2188db]"
                      : "border-[#e2e4e8] bg-white text-[#475569] hover:bg-[#f8fafc]"
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {shareAudience === "selected_groups" ? (
              <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-[6px] border border-[#e2e4e8] p-2">
                {studyGroups.length === 0 ? (
                  <p className="py-4 text-center text-[12.5px] text-[#858585]">
                    Lớp chưa có nhóm học tập nào.{" "}
                    <Link
                      href={`/teacher/classes/${classCode}/study-groups`}
                      className="text-[#2188db] underline"
                    >
                      Tạo nhóm
                    </Link>
                  </p>
                ) : (
                  studyGroups.map((g) => {
                    const checked = shareGroupIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className="flex cursor-pointer items-center justify-between rounded-[5px] px-2.5 py-1.5 text-[13px] hover:bg-[#f8fafc]"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setShareGroupIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== g.id)
                                  : [...prev, g.id]
                              )
                            }
                          />
                          <span className="font-medium text-[#1e293b]">
                            {g.name}
                          </span>
                        </span>
                        <span className="text-[11.5px] text-[#858585]">
                          {g.memberIds.length} HS
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            ) : null}

            {shareAudience === "selected_students" ? (
              <div className="space-y-2">
                <Input
                  value={shareStudentSearch}
                  onChange={(e) => setShareStudentSearch(e.target.value)}
                  placeholder="Tìm tên học sinh..."
                  className="h-8 rounded-[6px] border-[#e2e4e8] text-[12.5px]"
                />
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-[6px] border border-[#e2e4e8] p-2">
                  {students
                    .filter((s) =>
                      s.fullName
                        .toLowerCase()
                        .includes(shareStudentSearch.trim().toLowerCase())
                    )
                    .map((s) => {
                      const checked = shareStudentIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className="flex cursor-pointer items-center justify-between rounded-[5px] px-2 py-1.5 text-[13px] hover:bg-[#f8fafc]"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setShareStudentIds((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== s.id)
                                    : [...prev, s.id]
                                )
                              }
                            />
                            <span className="truncate font-medium text-[#1e293b]">
                              {s.fullName}
                            </span>
                          </span>
                          <span className="ml-2 truncate text-[11px] text-[#858585]">
                            {s.email}
                          </span>
                        </label>
                      );
                    })}
                </div>
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShareOpen(false)}
              className="rounded-[6px]"
            >
              Hủy
            </Button>
            <Button
              type="button"
              onClick={handleSaveShare}
              disabled={savingShare}
              className="rounded-[6px] bg-[#2188db]"
            >
              {savingShare ? "Đang lưu..." : "Lưu phân quyền"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete / Archive Confirmation Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">
              Xác nhận xóa bài tập
            </DialogTitle>
            <DialogDescription className="text-[13px] text-[#64748b]">
              Bạn chắc chắn muốn xóa &ldquo;{selected?.title}&rdquo;? Nếu bài tập đã có
              học sinh làm bài, hệ thống sẽ tự động chuyển sang trạng thái{" "}
              <span className="font-semibold text-[#1e293b]">lưu trữ</span> để bảo
              toàn toàn bộ lịch sử điểm số của học sinh.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteOpen(false)}
              className="rounded-[6px]"
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteAssignment}
              disabled={deleting}
              className="rounded-[6px]"
            >
              {deleting ? "Đang xử lý..." : "Xác nhận"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
