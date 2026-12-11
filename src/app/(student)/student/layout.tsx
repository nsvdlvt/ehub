import type { ReactNode } from "react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/shared/workspace-shell";
import { STUDENT_NAV_ITEMS } from "@/lib/navigation/nav-items";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const user = await requireStudentUser();
  const supabase = await createSupabaseServerClient();

  const { count } = await supabase
    .from("user_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  return (
    <WorkspaceShell
      userId={user.id}
      fullName={user.profile?.full_name ?? "Học sinh"}
      email={user.email}
      avatarUrl={user.profile?.avatar_url}
      schoolName={user.school?.name}
      roleLabel="Không gian Học sinh"
      navItems={STUDENT_NAV_ITEMS}
      initialUnreadCount={count ?? 0}
    >
      {children}
    </WorkspaceShell>
  );
}
