import { requireAuthenticatedUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  NotificationsPageClient,
  type NotificationRow,
} from "@/components/shared/notifications-page-client";

export default async function SharedNotificationsPage() {
  const user = await requireAuthenticatedUser();
  const supabase = await createSupabaseServerClient();

  const { data } = await supabase
    .from("user_notifications")
    .select(
      "id, is_read, created_at, notification:notifications(title, body, link, type)"
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const items: NotificationRow[] = (data ?? []).map((row) => {
    const n = Array.isArray(row.notification) ? row.notification[0] : row.notification;
    return {
      id: row.id,
      isRead: row.is_read,
      createdAt: row.created_at,
      title: n?.title ?? "Cập nhật",
      body: n?.body ?? "",
      link: n?.link ?? null,
      type: n?.type ?? "general",
    };
  });

  return (
    <>
      <NotificationsPageClient userId={user.id} initialItems={items} />
    </>
  );
}
