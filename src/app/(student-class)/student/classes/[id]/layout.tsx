import type { ReactNode } from "react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { WorkspaceShell } from "@/components/shared/workspace-shell";
import { buildStudentClassNavItems } from "@/lib/navigation/nav-items";

export default async function StudentClassLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id: classId } = await params;
  const user = await requireStudentUser();
  const [{ meta, badges }, supabase] = await Promise.all([
    loadStudentClassMeta(user, classId),
    createSupabaseServerClient(),
  ]);

  const { count: unreadCount } = await supabase
    .from("user_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  return (
    <WorkspaceShell
      key={`student-class-${classId}`}
      userId={user.id}
      fullName={user.profile?.full_name ?? "Học sinh"}
      email={user.email}
      avatarUrl={user.profile?.avatar_url}
      schoolName={user.school?.name}
      roleLabel="Không gian lớp học • Học sinh"
      classSidebar={meta.sidebar}
      navItems={buildStudentClassNavItems(meta.code, badges)}
      initialUnreadCount={unreadCount ?? 0}
    >
      {children}
    </WorkspaceShell>
  );
}
