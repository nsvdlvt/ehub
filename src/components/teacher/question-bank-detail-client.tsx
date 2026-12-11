"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  Heart,
  History,
  Loader2,
  Save,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DIFFICULTY_LABELS, QUESTION_TYPE_LABELS } from "@/constants/app";
import { formatDateTime } from "@/lib/utils/cn";
import type { DifficultyLevel, QuestionBankItem, RichTextDoc } from "@/types/database";
import { toast } from "sonner";

interface RevisionRow {
  id: string;
  revision_number: number;
  change_summary: string;
  created_at: string;
  editor_name: string | null;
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

export function QuestionBankDetailClient({
  item: initialItem,
  subjectName,
  gradeName,
  folderName,
  revisions,
}: {
  item: QuestionBankItem;
  subjectName: string | null;
  gradeName: string | null;
  folderName: string | null;
  revisions: RevisionRow[];
}) {
  const router = useRouter();
  const [item, setItem] = useState(initialItem);
  const [editing, setEditing] = useState(false);
  const [promptJson, setPromptJson] = useState<RichTextDoc>(
    initialItem.prompt_json ?? makeDoc(initialItem.prompt_text)
  );
  const [promptText, setPromptText] = useState(initialItem.prompt_text);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(initialItem.difficulty);
  const [points, setPoints] = useState(Number(initialItem.points ?? 1));
  const [chapter, setChapter] = useState(initialItem.chapter ?? "");
  const [topic, setTopic] = useState(initialItem.topic ?? "");
  const [explanationJson, setExplanationJson] = useState<RichTextDoc>(
    initialItem.explanation_json ?? makeDoc("")
  );
  const [changeSummary, setChangeSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleToggleFavorite = async () => {
    const next = !item.is_favorite;
    setItem((prev) => ({ ...prev, is_favorite: next }));
    const res = await fetch(`/api/teacher/question-bank/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_favorite: next }),
    });
    if (!res.ok) {
      setItem((prev) => ({ ...prev, is_favorite: !next }));
      toast.error("Không thể cập nhật yêu thích");
    }
  };

  const handleSave = async () => {
    if (!promptText.trim()) {
      toast.error("Nội dung câu hỏi không được để trống");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/teacher/question-bank/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt_json: promptJson,
          prompt_text: promptText.trim(),
          difficulty,
          points,
          chapter: chapter.trim() || null,
          topic: topic.trim() || null,
          explanation_json: explanationJson,
          changeSummary: changeSummary.trim() || "Cập nhật chi tiết câu hỏi",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể cập nhật câu hỏi");
        return;
      }
      setItem(json.item);
      setEditing(false);
      setChangeSummary("");
      toast.success("Đã cập nhật câu hỏi và ghi nhận phiên bản chỉnh sửa!");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const res = await fetch(`/api/teacher/question-bank/${item.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Không thể xóa câu hỏi");
      return;
    }
    toast.success("Đã xóa câu hỏi");
    router.push("/teacher/question-bank");
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/teacher/question-bank"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại Ngân hàng câu hỏi
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Chi tiết câu hỏi</h1>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Badge>{QUESTION_TYPE_LABELS[item.question_type]}</Badge>
            <Badge variant="secondary">
              {DIFFICULTY_LABELS[item.difficulty] ?? item.difficulty}
            </Badge>
            <Badge variant="outline">{item.points} điểm</Badge>
            {subjectName ? <Badge variant="outline">{subjectName}</Badge> : null}
            {gradeName ? <Badge variant="outline">{gradeName}</Badge> : null}
            {folderName ? <Badge variant="outline">Thư mục: {folderName}</Badge> : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleToggleFavorite}>
            <Heart
              className={`h-4 w-4 ${
                item.is_favorite ? "fill-rose-500 text-rose-500" : ""
              }`}
            />
            {item.is_favorite ? "Đã yêu thích" : "Yêu thích"}
          </Button>
          <Button
            variant={editing ? "secondary" : "outline"}
            size="sm"
            onClick={() => setEditing((prev) => !prev)}
          >
            <Edit3 className="h-4 w-4" />
            {editing ? "Hủy chỉnh sửa" : "Chỉnh sửa câu hỏi"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-4 w-4" />
            Xóa
          </Button>
        </div>
      </div>

      {/* Main Content / Editor */}
      {editing ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Chỉnh sửa nội dung câu hỏi</CardTitle>
            <CardDescription>
              Mỗi lần lưu sẽ tạo một phiên bản mới trong lịch sử chỉnh sửa bên dưới.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label>Độ khó</Label>
                <Select
                  value={difficulty}
                  onValueChange={(v) => setDifficulty(v as DifficultyLevel)}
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
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value) || 1)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Chương</Label>
                <Input value={chapter} onChange={(e) => setChapter(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Chủ đề</Label>
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Nội dung câu hỏi</Label>
              <RichTextEditor
                value={promptJson}
                onChange={(doc, plain) => {
                  setPromptJson(doc);
                  setPromptText(plain);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Lời giải / Giải thích</Label>
              <RichTextEditor
                compact
                value={explanationJson}
                onChange={(doc) => setExplanationJson(doc)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Tóm tắt thay đổi</Label>
              <Input
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="vd: Sửa lỗi công thức và cập nhật lời giải"
              />
            </div>

            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Lưu thay đổi
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Nội dung câu hỏi</CardTitle>
              <CardDescription>
                {item.chapter ? `Chương: ${item.chapter}` : "Chưa phân chương"}{" "}
                {item.topic ? `• Chủ đề: ${item.topic}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-border bg-muted/20 p-4">
                <RichTextRenderer
                  doc={item.prompt_json}
                  fallbackText={item.prompt_text}
                  className="text-sm"
                />
              </div>

              {/* Options & Correct Answer */}
              {Array.isArray(item.options_json) && item.options_json.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Các lựa chọn trả lời
                  </p>
                  {item.options_json.map((opt, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                        opt.is_correct
                          ? "border-emerald-500/50 bg-emerald-500/10 font-medium"
                          : "border-border"
                      }`}
                    >
                      <span>
                        <strong className="mr-2 font-mono text-xs">{opt.label}.</strong>
                        {opt.content_text}
                        {opt.match_target ? ` → ${opt.match_target}` : ""}
                      </span>
                      {opt.is_correct ? (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Đáp án đúng
                        </Badge>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {item.answer_key && Object.keys(item.answer_key).length > 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1">
                    Đáp án / Hướng dẫn chấm
                  </p>
                  {Array.isArray(item.answer_key.accepted_answers) ? (
                    <p>{(item.answer_key.accepted_answers as string[]).join(", ")}</p>
                  ) : (
                    <p className="whitespace-pre-wrap">
                      {String(item.answer_key.sample_answer ?? JSON.stringify(item.answer_key))}
                    </p>
                  )}
                </div>
              ) : null}

              {/* Explanation */}
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Giải thích đáp án
                </p>
                {item.explanation_json ? (
                  <RichTextRenderer doc={item.explanation_json} className="text-sm" />
                ) : (
                  <p className="text-sm text-muted-foreground">Chưa có lời giải thích nào.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Revision History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" />
            Lịch sử chỉnh sửa ({revisions.length})
          </CardTitle>
          <CardDescription>
            Nhật ký các thay đổi đã thực hiện cho câu hỏi này trong ngân hàng câu hỏi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {revisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có phiên bản chỉnh sửa nào.</p>
          ) : (
            <div className="divide-y divide-border">
              {revisions.map((rev) => (
                <div
                  key={rev.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0"
                >
                  <div>
                    <Badge variant="outline" className="mr-2">
                      v{rev.revision_number}
                    </Badge>
                    <span className="font-medium">{rev.change_summary}</span>
                    {rev.editor_name ? (
                      <span className="ml-2 text-xs text-muted-foreground">
                        bởi {rev.editor_name}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(rev.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Xóa câu hỏi?"
        description="Thao tác này sẽ xóa vĩnh viễn câu hỏi và toàn bộ lịch sử chỉnh sửa của nó."
        confirmLabel="Xóa"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
