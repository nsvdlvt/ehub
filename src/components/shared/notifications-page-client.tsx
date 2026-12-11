"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils/cn";

export interface NotificationRow {
  id: string;
  isRead: boolean;
  createdAt: string;
  title: string;
  body: string;
  link: string | null;
  type: string;
}

const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  assignment: "Bài tập",
  assignment_created: "Bài tập mới",
  assignment_reminder: "Nhắc nhở",
  grade: "Điểm số",
  graded: "Đã chấm bài",
  announcement: "Thông báo lớp",
  reminder: "Nhắc nhở",
  exam: "Đề thi",
  general: "Chung",
  system: "Hệ thống",
};

function formatNotificationType(type: string) {
  return NOTIFICATION_TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

export function NotificationsPageClient({
  userId,
  initialItems,
}: {
  userId: string;
  initialItems: NotificationRow[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<NotificationRow[]>(initialItems);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const unreadCount = items.filter((i) => !i.isRead).length;

  const filtered = useMemo(
    () => (filter === "unread" ? items.filter((i) => !i.isRead) : items),
    [items, filter]
  );

  const markAllRead = async () => {
    const supabase = createSupabaseBrowserClient();
    await supabase
      .from("user_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("is_read", false);
    setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
    router.refresh();
  };

  const handleOpen = async (item: NotificationRow) => {
    if (!item.isRead) {
      const supabase = createSupabaseBrowserClient();
      await supabase
        .from("user_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("user_id", userId);
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, isRead: true } : i))
      );
    }
    if (item.link) {
      router.push(item.link);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Trung tâm Thông báo</h1>
          <p className="text-sm text-muted-foreground">
            Cập nhật kịp thời về bài tập, nhắc nhở hạn nộp, điểm số và thông báo từ giáo viên.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-secondary p-0.5">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                filter === "all" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Tất cả ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                filter === "unread" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>
          {unreadCount > 0 ? (
            <Button variant="outline" size="sm" onClick={markAllRead}>
              <CheckCheck className="h-4 w-4" />
              Đánh dấu đã đọc tất cả
            </Button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={filter === "unread" ? "Bạn đã đọc hết thông báo!" : "Chưa có thông báo nào"}
          description="Các cập nhật về đề thi, điểm số và thông báo lớp học sẽ hiển thị tại đây."
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => (
            <Card
              key={item.id}
              onClick={() => handleOpen(item)}
              className={`cursor-pointer transition-colors hover:border-primary/40 ${
                item.isRead ? "opacity-80" : "border-primary/30 bg-primary/5"
              }`}
            >
              <CardContent className="flex items-start justify-between gap-4 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.isRead ? (
                      <span className="h-2 w-2 rounded-full bg-primary" />
                    ) : null}
                    <p className="font-semibold text-sm">{item.title}</p>
                    <Badge variant="outline" className="text-[10px]">
                      {formatNotificationType(item.type)}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{item.body}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                  </p>
                </div>
                {item.link ? (
                  <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
