import type { ReactNode } from "react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { WorkspaceShell } from "@/components/shared/workspace-shell";
import { buildTeacherClassNavItems } from "@/lib/navigation/nav-items";

export default async function TeacherClassLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id: classId } = await params;
  const user = await requireTeacherUser();
  const [{ meta, badges }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classId),
    createSupabaseServerClient(),
  ]);

  const { count: unreadCount } = await supabase
    .from("user_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  return (
    <WorkspaceShell
      key={`teacher-class-${classId}`}
      userId={user.id}
      fullName={user.profile?.full_name ?? "Giáo viên"}
      email={user.email}
      avatarUrl={user.profile?.avatar_url}
      schoolName={user.school?.name}
      roleLabel="Không gian lớp học • Giáo viên"
      classSidebar={meta.sidebar}
      navItems={buildTeacherClassNavItems(meta.code, badges)}
      initialUnreadCount={unreadCount ?? 0}
    >
      {children}
    </WorkspaceShell>
  );
}
