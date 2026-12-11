import type { ReactNode } from "react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/shared/workspace-shell";
import { TEACHER_NAV_ITEMS } from "@/lib/navigation/nav-items";

export default async function TeacherLayout({ children }: { children: ReactNode }) {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();

  const { count } = await supabase
    .from("user_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  return (
    <WorkspaceShell
      userId={user.id}
      fullName={user.profile?.full_name ?? "Giáo viên"}
      email={user.email}
      avatarUrl={user.profile?.avatar_url}
      schoolName={user.school?.name}
      roleLabel="Không gian giáo viên"
      navItems={TEACHER_NAV_ITEMS}
      initialUnreadCount={count ?? 0}
    >
      {children}
    </WorkspaceShell>
  );
}
