import { notFound } from "next/navigation";
import { requireAuthenticatedUser, requireTeacherUser, requireStudentUser, canAccessAssignment, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { loadStudentClassMeta, loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { permittedItems, buildStudentClassNavItems, buildTeacherClassNavItems, STUDENT_NAV_ITEMS, TEACHER_NAV_ITEMS } from "@/lib/navigation/nav-items";
import { WorkspaceShell } from "./workspace-shell";

type Scope = "teacher" | "student" | "account";
export async function ApplicationLayout({ children, scope, classId, assignmentId, attemptId }: {
  children: React.ReactNode;
  scope: Scope;
  classId?: string;
  assignmentId?: string;
  attemptId?: string;
}) {
  const user = await (scope === "teacher" ? requireTeacherUser() :
    scope === "student" ? requireStudentUser() : requireAuthenticatedUser());
  const teacher = scope === "teacher" || (scope === "account" && (hasRole(user,"teacher") || isSchoolAdmin(user)));
  const db = await createSupabaseServerClient();
  if (attemptId) {
    const { data } = await db.from("exam_attempts").select("assignment_id, student_id")
      .eq("school_id", user.schoolId!).eq("id", attemptId).maybeSingle();
    if (!data || (!teacher && data.student_id !== user.id)) notFound();
    assignmentId = data.assignment_id;
  }
  if (assignmentId) {
    if (teacher && !(await canAccessAssignment(user, assignmentId))) notFound();
    const { data } = await db.from("assignments").select("class_id")
      .eq("school_id", user.schoolId!).eq("id", assignmentId).maybeSingle();
    if (!data) notFound();
    classId = data.class_id ?? undefined;
  }
  let sidebar;
  let items = teacher ? TEACHER_NAV_ITEMS : hasRole(user,"student") ? STUDENT_NAV_ITEMS : [];
  if (classId && teacher) {
    const { meta, badges } = await loadTeacherClassMeta(user, classId);
    sidebar = meta.sidebar;
    items = buildTeacherClassNavItems(meta.code, badges);
  } else if (classId) {
    const { meta, badges } = await loadStudentClassMeta(user, classId);
    sidebar = meta.sidebar;
    items = buildStudentClassNavItems(meta.code, badges);
  }
  // Class management is granted only after loadTeacherClassMeta verifies access.
  items = permittedItems(items, teacher ? "teacher" : "student",
    new Set(teacher ? (sidebar ? ["manageClass", "manageAssignments"] : ["manageAssignments"]) : []));
  const role = teacher ? "Giáo viên" : hasRole(user,"student") ? "Học sinh" : "Tài khoản";
  return <WorkspaceShell userId={user.id} fullName={user.profile?.full_name ?? role}
    email={user.email} avatarUrl={user.profile?.avatar_url} schoolName={user.school?.name}
    roleLabel={sidebar ? "Lớp học • " + role : "Không gian " + role}
    classSidebar={sidebar} navItems={items}>{children}</WorkspaceShell>;
}
