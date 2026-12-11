"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Megaphone, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/shared/search-input";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface ClassAnnouncementRow {
  id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
}

export function ClassAnnouncementsClient({
  classId,
  className,
  announcements,
}: {
  classId: string;
  className: string;
  announcements: ClassAnnouncementRow[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [posting, setPosting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return announcements;
    return announcements.filter(
      (a) =>
        a.title.toLowerCase().includes(q) || a.content.toLowerCase().includes(q)
    );
  }, [announcements, search]);

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/teacher/classes/${classId}/announcements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          isPinned,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể đăng thông báo");
        return;
      }
      toast.success("Đã đăng thông báo tới học sinh trong lớp");
      setTitle("");
      setContent("");
      setIsPinned(false);
      router.refresh();
    } finally {
      setPosting(false);
    }
  };

  const handleTogglePin = async (announcementId: string, nextPinned: boolean) => {
    const res = await fetch(`/api/teacher/classes/${classId}/announcements`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ announcementId, isPinned: nextPinned }),
    });
    if (!res.ok) {
      toast.error("Không thể cập nhật trạng thái ghim");
      return;
    }
    toast.success(nextPinned ? "Đã ghim thông báo" : "Đã bỏ ghim thông báo");
    router.refresh();
  };

  const handleDelete = async (announcementId: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classId}/announcements?announcementId=${encodeURIComponent(announcementId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa thông báo");
      return;
    }
    toast.success("Đã xóa thông báo");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Thông báo lớp {className}</h1>
        <p className="text-sm text-muted-foreground">
          Gửi thông báo học tập, nhắc nhở lịch kiểm tra và ghim tin quan trọng cho lớp.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Đăng thông báo mới</CardTitle>
            <CardDescription>
              Học sinh trong lớp {className} sẽ nhận thông báo ngay khi bạn đăng.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePost} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ann-title">Tiêu đề</Label>
                <Input
                  id="ann-title"
                  placeholder="Lịch kiểm tra 45 phút tuần này"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ann-content">Nội dung</Label>
                <Textarea
                  id="ann-content"
                  rows={5}
                  placeholder="Nhập nội dung chi tiết thông báo..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  required
                />
              </div>

              <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm cursor-pointer">
                <span>Ghim lên đầu lớp</span>
                <Switch checked={isPinned} onCheckedChange={setIsPinned} />
              </label>

              <Button type="submit" className="w-full" disabled={posting}>
                {posting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Đăng thông báo
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Bảng tin thông báo ({announcements.length})
              </CardTitle>
              <CardDescription>
                Thông báo được ghim sẽ luôn hiển thị ở trên cùng trong lớp.
              </CardDescription>
            </div>
            <div className="w-full sm:w-64">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Tìm thông báo..."
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {filtered.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="Chưa có thông báo nào"
                description="Đăng thông báo đầu tiên để cập nhật thông tin tới học sinh trong lớp."
              />
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-border p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {item.is_pinned ? (
                        <Badge variant="default" className="gap-1">
                          <Pin className="h-3 w-3" />
                          Đã ghim
                        </Badge>
                      ) : null}
                      <p className="font-semibold text-sm">{item.title}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground mr-1">
                        {formatDateTime(item.created_at)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        title={item.is_pinned ? "Bỏ ghim" : "Ghim thông báo"}
                        onClick={() => handleTogglePin(item.id, !item.is_pinned)}
                      >
                        {item.is_pinned ? (
                          <PinOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Pin className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Xóa thông báo"
                        onClick={() => handleDelete(item.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                    {item.content}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
