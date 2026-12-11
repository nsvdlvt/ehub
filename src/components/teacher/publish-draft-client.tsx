"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  Rocket,
  Save,
  Shield,
  Shuffle,
  Users,
} from "lucide-react";
import { DraftWorkflowSteps } from "@/components/teacher/draft-workflow-steps";
import type { DraftConfigJson, HydratedAssignmentDraft } from "@/lib/classes/draft-types";
import type {
  ResultReleaseMode,
  ScoringMethod,
  StudentResultPermission,
} from "@/features/grading/exam-policies";

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocal(val: string): string | null {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface ClassStudyGroupItem {
  id: string;
  name: string;
  memberIds: string[];
}

export function PublishDraftClient({
  classCode,
  className,
  draft,
  studyGroups: initialStudyGroups,
  classStudents,
}: {
  classCode: string;
  className: string;
  draft: HydratedAssignmentDraft;
  studyGroups: ClassStudyGroupItem[];
  classStudents: Array<{ id: string; full_name: string; email: string }>;
}) {
  const isDocument = draft.creationMode === "original_document";

  const [title, setTitle] = useState(draft.title);
  const [config, setConfig] = useState<DraftConfigJson>(draft.configJson);
  const [passwordPlain, setPasswordPlain] = useState("");
  const [enableStartTime, setEnableStartTime] = useState(Boolean(draft.configJson.startsAt));
  const [enableDeadline, setEnableDeadline] = useState(Boolean(draft.configJson.dueAt));

  const [studyGroups, setStudyGroups] = useState<ClassStudyGroupItem[]>(initialStudyGroups);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupStudentIds, setNewGroupStudentIds] = useState<string[]>([]);
  const [savingGroup, setSavingGroup] = useState(false);

  const [publishMode, setPublishMode] = useState<"publish" | "schedule" | "draft">("publish");
  const [scheduledAt, setScheduledAt] = useState<string>(
    toDatetimeLocal(draft.configJson.scheduledPublishAt ?? draft.configJson.startsAt)
  );
  const [submitting, setSubmitting] = useState(false);
  const [savingDraftOnly, setSavingDraftOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishedAssignmentId, setPublishedAssignmentId] = useState<string | null>(null);

  const summary = useMemo(() => {
    const totalPoints = draft.questions.reduce(
      (sum, q) => sum + Number(q.points || 0),
      0
    );
    const missingAnswerCount = draft.questions.filter((q) => {
      if (q.questionType === "single_choice" || q.questionType === "multiple_choice") {
        return !q.options.some((o) => o.isCorrect);
      }
      return false;
    }).length;
    return { totalPoints, missingAnswerCount };
  }, [draft.questions]);

  const blockingIssues = useMemo(() => {
    const issues: string[] = [];
    if (!title.trim()) {
      issues.push("Vui lòng nhập tên bài tập.");
    }
    if (isDocument) {
      if (draft.filesJson.length === 0) {
        issues.push("Chưa tải lên file đề bài gốc nào.");
      }
    } else if (draft.questions.length === 0) {
      issues.push("Chưa có câu hỏi nào trong bài tập.");
    }
    if (!Number.isInteger(Number(config.maxAttempts)) || Number(config.maxAttempts) < 1) {
      issues.push("Số lần làm bài phải là số nguyên dương (>= 1).");
    }
    if (config.passwordEnabled && !config.passwordSet && !passwordPlain.trim()) {
      issues.push("Bạn đã bật mật khẩu bài thi — hãy nhập mật khẩu.");
    }
    if (config.resultReleaseMode === "scheduled" && !config.resultReleaseAt) {
      issues.push("Vui lòng chọn thời điểm công bố kết quả.");
    }
    if (config.audienceType === "selected_groups" && config.targetGroupIds.length === 0) {
      issues.push("Vui lòng chọn ít nhất một nhóm học tập.");
    }
    if (publishMode === "schedule" && !scheduledAt) {
      issues.push("Chưa chọn thời điểm mở bài cho chế độ Lên lịch xuất bản.");
    }
    return issues;
  }, [
    config,
    draft.filesJson.length,
    draft.questions.length,
    isDocument,
    passwordPlain,
    publishMode,
    scheduledAt,
    title,
  ]);

  const syncSettingsToDraft = async (): Promise<boolean> => {
    const cleanConfig = {
      ...config,
      startsAt: enableStartTime ? config.startsAt : null,
      dueAt: enableDeadline ? config.dueAt : null,
      ...(passwordPlain.trim() ? { passwordPlain: passwordPlain.trim() } : {}),
    };
    const patchRes = await fetch(
      `/api/teacher/classes/${classCode}/drafts/${draft.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || draft.title,
          configJson: cleanConfig,
        }),
      }
    );
    const patchData = await patchRes.json();
    if (!patchRes.ok) {
      throw new Error(patchData.error || "Không thể lưu cấu hình bài tập.");
    }
    if (patchData.draft?.configJson) {
      setConfig(patchData.draft.configJson);
      setPasswordPlain("");
    }
    return true;
  };

  const handleSaveSettingsOnly = async () => {
    setSavingDraftOnly(true);
    setError(null);
    try {
      await syncSettingsToDraft();
      setNotice("Đã lưu toàn bộ thông tin & cấu hình bài tập vào bản nháp.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu.");
    } finally {
      setSavingDraftOnly(false);
    }
  };

  const handleConfirm = async () => {
    if (blockingIssues.length > 0) {
      setError(blockingIssues[0]);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await syncSettingsToDraft();
      const isoSchedule = scheduledAt ? new Date(scheduledAt).toISOString() : null;
      const res = await fetch(
        `/api/teacher/classes/${classCode}/drafts/${draft.id}/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: publishMode,
            scheduledPublishAt: isoSchedule,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể xuất bản bài tập.");
      }
      setPublishedAssignmentId(data.assignmentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateStudyGroup = async () => {
    if (!newGroupName.trim()) return;
    setSavingGroup(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classCode}/study-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newGroupName.trim(),
          studentIds: newGroupStudentIds,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.group) {
        throw new Error(data.error || "Không thể tạo nhóm học tập.");
      }
      setStudyGroups((prev) => [...prev, data.group]);
      setConfig((c) => ({
        ...c,
        audienceType: "selected_groups",
        targetGroupIds: [...c.targetGroupIds, data.group.id],
      }));
      setNewGroupName("");
      setNewGroupStudentIds([]);
      setCreatingGroup(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tạo nhóm học tập.");
    } finally {
      setSavingGroup(false);
    }
  };

  const backHref = isDocument
    ? `/teacher/classes/${classCode}/assignments/create/${draft.id}/document-review`
    : `/teacher/classes/${classCode}/assignments/create/${draft.id}/extensions`;

  if (publishedAssignmentId) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-8">
        <div className="space-y-4 rounded-2xl border border-emerald-300 bg-emerald-50/40 p-8 text-center dark:border-emerald-800 dark:bg-emerald-950/20">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">
            {publishMode === "draft"
              ? "Đã lưu bản nháp bài tập!"
              : publishMode === "schedule"
              ? "Đã lên lịch xuất bản bài tập!"
              : "Đã xuất bản bài tập cho lớp!"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Bài tập <strong className="text-foreground">{title}</strong> đã sẵn sàng trong
            lớp <strong className="text-foreground">{className}</strong>.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
            <Link
              href={`/teacher/classes/${classCode}/assignments/${publishedAssignmentId}/monitor`}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              <Radio className="h-4 w-4" />
              Mở màn hình Giám sát thi
            </Link>
            <Link
              href={`/teacher/classes/${classCode}/assignments/${publishedAssignmentId}`}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-5 py-2.5 text-sm font-semibold hover:bg-muted"
            >
              <Eye className="h-4 w-4" />
              Xem chi tiết bài tập
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            {isDocument ? "Quay lại Rà soát tài liệu" : "Quay lại Bước 2: Mở rộng"}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Thông tin &amp; Cấu hình bài tập — Lớp {className}
          </h1>
          <p className="text-sm text-muted-foreground">
            Hoàn thiện cài đặt thời gian, quyền học sinh, bảng điểm, đảo đề và đối tượng giao bài.
          </p>
        </div>

        {!isDocument && (
          <DraftWorkflowSteps
            classCode={classCode}
            draftId={draft.id}
            activeStep="publish"
            onNavigate={async (href) => {
              await syncSettingsToDraft();
              window.location.assign(href);
            }}
          />
        )}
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Compact Settings Cards (Part 3) */}
        <div className="space-y-5 lg:col-span-7">
          {/* 3.1 Basic Information & Security */}
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
              <FileText className="h-4 w-4 text-primary" />
              Thông tin cơ bản &amp; Bảo mật
            </h2>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Tên bài tập *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Kiểm tra Giữa kỳ Tiếng Anh..."
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary"
              />
            </div>

            {/* Password Switch */}
            <div className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3.5">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-amber-600" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">Mật khẩu bài tập</p>
                    <p className="text-[11px] text-muted-foreground">
                      Học sinh phải nhập đúng mật khẩu mới có thể bắt đầu làm bài.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={config.passwordEnabled}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, passwordEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-primary"
                />
              </label>

              {config.passwordEnabled && (
                <div className="space-y-1">
                  <input
                    type="password"
                    value={passwordPlain}
                    onChange={(e) => setPasswordPlain(e.target.value)}
                    placeholder={
                      config.passwordSet
                        ? "Đã đặt mật khẩu (nhập mật khẩu mới nếu muốn thay đổi)"
                        : "Nhập mật khẩu phòng thi..."
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
                  />
                </div>
              )}
            </div>

            {/* Duration, Start Time, Deadline */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border p-3">
                <label className="flex cursor-pointer items-center justify-between text-xs font-semibold">
                  <span>Thời gian làm bài (phút)</span>
                  <input
                    type="checkbox"
                    checked={config.isTimed}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, isTimed: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary"
                  />
                </label>
                {config.isTimed && (
                  <div className="space-y-2">
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={config.durationMinutes}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          durationMinutes: Math.max(1, Number(e.target.value) || 45),
                        }))
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold"
                    />
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={config.autoSubmitOnExpire}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            autoSubmitOnExpire: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 accent-primary"
                      />
                      Tự động nộp khi hết giờ
                    </label>
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-border p-3">
                <label className="flex cursor-pointer items-center justify-between text-xs font-semibold">
                  <span>Thời gian bắt đầu</span>
                  <input
                    type="checkbox"
                    checked={enableStartTime}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnableStartTime(next);
                      if (!next) setConfig((c) => ({ ...c, startsAt: null }));
                    }}
                    className="h-4 w-4 accent-primary"
                  />
                </label>
                {enableStartTime && (
                  <input
                    type="datetime-local"
                    value={toDatetimeLocal(config.startsAt)}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        startsAt: fromDatetimeLocal(e.target.value),
                      }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border p-3">
              <label className="flex cursor-pointer items-center justify-between text-xs font-semibold">
                <span>Hạn chót nộp bài (Deadline)</span>
                <input
                  type="checkbox"
                  checked={enableDeadline}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setEnableDeadline(next);
                    if (!next) setConfig((c) => ({ ...c, dueAt: null }));
                  }}
                  className="h-4 w-4 accent-primary"
                />
              </label>
              {enableDeadline && (
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="datetime-local"
                    value={toDatetimeLocal(config.dueAt)}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        dueAt: fromDatetimeLocal(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={config.allowLateSubmission}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          allowLateSubmission: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    Cho phép nộp muộn sau deadline
                  </label>
                </div>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-2 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border px-3 py-2.5">
                <span className="font-medium">Đánh dấu là Bài kiểm tra</span>
                <input
                  type="checkbox"
                  checked={config.assignmentKind === "exam"}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      assignmentKind: e.target.checked ? "exam" : "assignment",
                    }))
                  }
                  className="h-4 w-4 accent-primary"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border px-3 py-2.5">
                <span className="font-medium">Không cho xem lại bài sau khi nộp</span>
                <input
                  type="checkbox"
                  checked={config.preventAnswerReview}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      preventAnswerReview: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-primary"
                />
              </label>
            </div>
          </section>

          {/* 3.2 - 3.5 Student Permissions, Attempts, Scoring Method, Randomization */}
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
              <Shield className="h-4 w-4 text-primary" />
              Quyền học sinh, Bảng điểm &amp; Giám sát
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Quyền của học sinh
                </label>
                <select
                  value={config.studentResultPermission}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      studentResultPermission: e.target.value as StudentResultPermission,
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <option value="score_answers_and_explanations">
                    Xem điểm, đáp án và lời giải
                  </option>
                  <option value="score_and_answers">Xem điểm và đáp án đúng</option>
                  <option value="score_only">Chỉ xem điểm</option>
                  <option value="none">Không hiển thị kết quả sau nộp</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Thời điểm công bố kết quả
                </label>
                <select
                  value={config.resultReleaseMode}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      resultReleaseMode: e.target.value as ResultReleaseMode,
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <option value="immediate">Ngay sau khi nộp bài</option>
                  <option value="after_teacher_release">
                    Sau khi giáo viên chủ động công bố
                  </option>
                  <option value="scheduled">Theo lịch hẹn giờ cụ thể</option>
                </select>
              </div>
            </div>

            {config.resultReleaseMode === "scheduled" && (
              <div className="space-y-1">
                <label className="text-xs font-medium">Giờ công bố kết quả *</label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocal(config.resultReleaseAt)}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      resultReleaseAt: fromDatetimeLocal(e.target.value),
                    }))
                  }
                  className="w-full max-w-xs rounded-lg border border-border bg-background px-3 py-1.5 text-xs"
                />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Số lần làm bài
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={config.maxAttempts}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      maxAttempts: Math.max(1, parseInt(e.target.value || "1", 10)),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Thiết lập bảng điểm
                </label>
                <select
                  value={config.scoringMethod}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      scoringMethod: e.target.value as ScoringMethod,
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <option value="highest">Lấy điểm cao nhất</option>
                  <option value="latest">Lấy điểm lần cuối cùng</option>
                  <option value="first">Lấy điểm lần làm đầu tiên</option>
                  <option value="average">Tính điểm trung bình các lần</option>
                </select>
              </div>
            </div>

            {!isDocument && (
              <div className="space-y-2.5 border-t border-border pt-3">
                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-border p-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold">
                      <Shuffle className="h-3.5 w-3.5 text-primary" />
                      Đảo thứ tự câu trong tất cả các phần
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Tự động đảo vị trí câu hỏi cho từng học sinh nhưng giữ nguyên các câu
                      chung Bài đọc hiểu / Reading Group đi liền nhau.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.shuffleQuestions}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, shuffleQuestions: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                </label>

                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-border p-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold">
                      <Shuffle className="h-3.5 w-3.5 text-blue-600" />
                      Đảo thứ tự đáp án trong tất cả các phần
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Đảo vị trí A/B/C/D cho mỗi lượt làm bài và lưu thứ tự riêng theo ID,
                      chấm điểm chính xác theo ID phương án.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.shuffleOptions}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, shuffleOptions: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                </label>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 border-t border-border pt-3">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border px-3 py-2.5 text-xs">
                <div>
                  <span className="font-semibold block">Giám sát toàn màn hình</span>
                  <span className="text-[11px] text-muted-foreground">
                    Ghi nhận sự kiện thoát fullscreen
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={config.fullscreenMonitoring}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      fullscreenMonitoring: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-primary"
                />
              </label>

              <div className="space-y-1 rounded-xl border border-border px-3 py-2 text-xs">
                <label className="font-semibold">Gộp thông báo giám sát (giây)</label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={config.monitoringThrottleSeconds}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      monitoringThrottleSeconds: Math.max(5, Number(e.target.value) || 30),
                    }))
                  }
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1 text-xs"
                />
              </div>
            </div>
          </section>

          {/* 3.6 Assignment Audience ("Phòng dành cho") */}
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
              <Users className="h-4 w-4 text-primary" />
              Phòng dành cho
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                onClick={() => setConfig((c) => ({ ...c, audienceType: "all_class" }))}
                className={`rounded-xl border-2 p-3 text-left font-semibold transition-colors ${
                  config.audienceType === "all_class"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                Tất cả thành viên lớp ({classStudents.length})
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfig((c) => ({ ...c, audienceType: "selected_groups" }))
                }
                className={`rounded-xl border-2 p-3 text-left font-semibold transition-colors ${
                  config.audienceType === "selected_groups"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                Nhóm học tập được chọn ({studyGroups.length})
              </button>
            </div>

            {config.audienceType === "selected_groups" && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    Chọn nhóm học tập trong lớp {className}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCreatingGroup((v) => !v)}
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tạo nhóm mới
                  </button>
                </div>

                {creatingGroup && (
                  <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="Tên nhóm (VD: Nhóm Ôn HSG, Ca 1)..."
                      className="w-full rounded-lg border border-border px-2.5 py-1.5 text-xs"
                    />
                    <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                      {classStudents.map((stu) => {
                        const checked = newGroupStudentIds.includes(stu.id);
                        return (
                          <label
                            key={stu.id}
                            className="flex cursor-pointer items-center gap-2 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setNewGroupStudentIds((prev) =>
                                  e.target.checked
                                    ? [...prev, stu.id]
                                    : prev.filter((id) => id !== stu.id)
                                )
                              }
                            />
                            <span>{stu.full_name}</span>
                          </label>
                        );
                      })}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCreatingGroup(false)}
                        className="rounded-lg border border-border px-2.5 py-1 text-xs"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={savingGroup || !newGroupName.trim()}
                        onClick={() => void handleCreateStudyGroup()}
                        className="rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                      >
                        Lưu nhóm
                      </button>
                    </div>
                  </div>
                )}

                {studyGroups.length === 0 ? (
                  <p className="text-muted-foreground">
                    Lớp chưa có nhóm học tập nào. Hãy bấm &quot;+ Tạo nhóm mới&quot;.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {studyGroups.map((g) => {
                      const selected = config.targetGroupIds.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-background px-3 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(e) =>
                                setConfig((c) => ({
                                  ...c,
                                  targetGroupIds: e.target.checked
                                    ? [...c.targetGroupIds, g.id]
                                    : c.targetGroupIds.filter((id) => id !== g.id),
                                }))
                              }
                            />
                            <span className="font-semibold">{g.name}</span>
                          </div>
                          <span className="text-muted-foreground">
                            {g.memberIds.length} thành viên
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Final Summary & Publish Controls */}
        <aside className="space-y-5 lg:col-span-5">
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {isDocument ? (
                <FileSpreadsheet className="h-4 w-4 text-violet-600" />
              ) : (
                <BookOpen className="h-4 w-4 text-primary" />
              )}
              Tổng kết trước khi xuất bản
            </h2>

            {isDocument ? (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">File đề gốc:</span>
                  <strong>{draft.filesJson.length} tệp</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Lời giải đính kèm:</span>
                  <strong>{draft.solutionFile ? "Đã có" : "Không có"}</strong>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tổng số câu hỏi:</span>
                  <strong>{draft.questions.length} câu</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tổng điểm:</span>
                  <strong>{summary.totalPoints} điểm</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nhóm bài đọc:</span>
                  <strong>{draft.readingGroups.length}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">File lời giải / Audio:</span>
                  <strong>
                    {draft.extensionsJson.solutionFiles.length} lời giải ·{" "}
                    {draft.extensionsJson.audioFiles.length} audio
                  </strong>
                </div>
                {summary.missingAnswerCount > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-2.5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    Lưu ý: Có {summary.missingAnswerCount} câu trắc nghiệm chưa chọn đáp án đúng.
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-bold text-foreground">Chọn hình thức phát hành</h2>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setPublishMode("publish")}
                className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors ${
                  publishMode === "publish"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <Rocket className="h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold">Xuất bản ngay</p>
                  <p className="text-[11px] text-muted-foreground">
                    Giao bài ngay lập tức tới học sinh đã chọn và gửi thông báo.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPublishMode("schedule")}
                className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors ${
                  publishMode === "schedule"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <CalendarClock className="h-4 w-4 shrink-0 text-blue-600" />
                <div>
                  <p className="text-xs font-bold">Lên lịch xuất bản</p>
                  <p className="text-[11px] text-muted-foreground">
                    Đặt lịch giờ mở đề tự động cho học sinh.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPublishMode("draft")}
                className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors ${
                  publishMode === "draft"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <Save className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-xs font-bold">Lưu bản nháp</p>
                  <p className="text-[11px] text-muted-foreground">
                    Lưu cấu hình, chưa hiển thị cho học sinh.
                  </p>
                </div>
              </button>
            </div>

            {publishMode === "schedule" && (
              <div className="space-y-1">
                <label className="text-xs font-semibold">Thời gian mở đề *</label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                />
              </div>
            )}

            {blockingIssues.length > 0 && (
              <div className="space-y-1 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                {blockingIssues.map((msg, i) => (
                  <div key={i}>• {msg}</div>
                ))}
              </div>
            )}

            <div className="space-y-2 border-t border-border pt-3">
              <button
                type="button"
                disabled={submitting || blockingIssues.length > 0}
                onClick={() => void handleConfirm()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {publishMode === "publish"
                  ? "Xác nhận Xuất bản ngay"
                  : publishMode === "schedule"
                  ? "Xác nhận Lên lịch"
                  : "Lưu vào Nháp lớp"}
              </button>

              <button
                type="button"
                disabled={savingDraftOnly || submitting}
                onClick={() => void handleSaveSettingsOnly()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                {savingDraftOnly ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Lưu cấu hình vào bản nháp
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
