"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils/cn";

interface NotificationItem {
  id: string;
  is_read: boolean;
  created_at: string;
  notification: {
    id: string;
    title: string;
    body: string;
    link: string | null;
    type: string;
  } | null;
}

export function NotificationCenter({ userId }: { userId: string }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;

    const fetchLatest = async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase
          .from("user_notifications")
          .select(
            "id, is_read, created_at, notification:notifications(id, title, body, link, type)"
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(15);

        if (active && data) {
          const normalized = data.map((row) => ({
            id: row.id,
            is_read: row.is_read,
            created_at: row.created_at,
            notification: Array.isArray(row.notification)
              ? (row.notification[0] ?? null)
              : row.notification,
          }));
          setItems(normalized);
        }
      } catch {
        // Ignore if env not yet configured
      }
    };

    void fetchLatest();

    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    try {
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(`user-notifications-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "user_notifications",
            filter: `user_id=eq.${userId}`,
          },
          () => {
            void fetchLatest();
          }
        )
        .subscribe();
    } catch {
      // Ignore realtime errors in unconfigured environments
    }

    return () => {
      active = false;
      if (channel) {
        const supabase = createSupabaseBrowserClient();
        supabase.removeChannel(channel);
      }
    };
  }, [userId]);

  const unreadCount = items.filter((item) => !item.is_read).length;

  const markAllRead = async () => {
    const supabase = createSupabaseBrowserClient();
    await supabase
      .from("user_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("is_read", false);
    setItems((prev) => prev.map((i) => ({ ...i, is_read: true })));
  };

  const markOneRead = async (id: string) => {
    const supabase = createSupabaseBrowserClient();
    await supabase
      .from("user_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId);
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, is_read: true } : i)));
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Thông báo"
          className="relative"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 ? (
            <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-primary" />
          ) : null}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-80 sm:w-96 rounded-2xl border border-border bg-popover p-0 text-popover-foreground shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Thông báo</p>
              <p className="text-xs text-muted-foreground">
                {unreadCount} thông báo chưa đọc
              </p>
            </div>
            {unreadCount > 0 ? (
              <Button variant="ghost" size="sm" onClick={markAllRead}>
                <CheckCheck className="h-3.5 w-3.5" />
                Đánh dấu đã đọc tất cả
              </Button>
            ) : null}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                Chưa có thông báo nào.
              </div>
            ) : (
              items.map((item) => {
                const content = (
                  <div
                    onClick={() => !item.is_read && markOneRead(item.id)}
                    className={`px-4 py-3 transition-colors hover:bg-muted/50 cursor-pointer ${
                      item.is_read ? "opacity-75" : "bg-primary/5"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium leading-snug">
                        {item.notification?.title ?? "Cập nhật"}
                      </p>
                      {!item.is_read ? (
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                      {item.notification?.body}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {formatDateTime(item.created_at)}
                    </p>
                  </div>
                );

                return item.notification?.link ? (
                  <Link
                    key={item.id}
                    href={item.notification.link}
                    onClick={() => setOpen(false)}
                    className="block"
                  >
                    {content}
                  </Link>
                ) : (
                  <div key={item.id}>{content}</div>
                );
              })
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
