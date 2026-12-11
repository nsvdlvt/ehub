import { requireAuthenticatedUser, hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/shared/workspace-shell";
import { STUDENT_NAV_ITEMS, TEACHER_NAV_ITEMS } from "@/lib/navigation/nav-items";
import {
  NotificationsPageClient,
  type NotificationRow,
} from "@/components/shared/notifications-page-client";

export default async function SharedNotificationsPage() {
  const user = await requireAuthenticatedUser();
  const isTeacher = hasRole(user, "teacher");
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
    <WorkspaceShell
      userId={user.id}
      fullName={user.profile?.full_name ?? "Người dùng"}
      email={user.email}
      avatarUrl={user.profile?.avatar_url}
      schoolName={user.school?.name}
      roleLabel={isTeacher ? "Không gian Giáo viên" : "Không gian Học sinh"}
      navItems={isTeacher ? TEACHER_NAV_ITEMS : STUDENT_NAV_ITEMS}
    >
      <NotificationsPageClient userId={user.id} initialItems={items} />
    </WorkspaceShell>
  );
}
