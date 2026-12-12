import { cache } from "react";
import { redirect } from "next/navigation";
import { getCurrentUserContext } from "@/lib/auth/session";
import { isUuid } from "@/lib/classes/code";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole, AuthenticatedUserContext } from "@/types/database";

export function hasRole(
  user: Pick<AuthenticatedUserContext, "roles"> | null | undefined,
  role: AppRole
): boolean {
  if (!user) return false;
  return user.roles.includes(role);
}

export function isSchoolAdmin(
  user: Pick<AuthenticatedUserContext, "roles"> | null | undefined
): boolean {
  return hasRole(user, "school_admin") || hasRole(user, "super_admin");
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedUserContext> {
  const user = await getCurrentUserContext();
  if (!user) {
    redirect("/login");
  }
  if (!user.onboardingCompleted || !user.schoolId) {
    redirect("/onboarding");
  }
  return user;
}

export async function requireTeacherUser(): Promise<AuthenticatedUserContext> {
  const user = await requireAuthenticatedUser();
  if (!hasRole(user, "teacher") && !isSchoolAdmin(user)) {
    if (hasRole(user, "student")) {
      redirect("/student");
    }
    redirect("/onboarding");
  }
  return user;
}

export async function requireStudentUser(): Promise<AuthenticatedUserContext> {
  const user = await requireAuthenticatedUser();
  if (!hasRole(user, "student")) {
    if (hasRole(user, "teacher")) {
      redirect("/teacher");
    }
    redirect("/onboarding");
  }
  return user;
}

const canAccessClassCached = cache(
  async (
    userId: string,
    schoolId: string,
    isAdmin: boolean,
    isTeacher: boolean,
    isStudent: boolean,
    classIdOrCode: string
  ): Promise<boolean> => {
    const supabase = await createSupabaseServerClient();
    const normalized = decodeURIComponent(classIdOrCode).trim();

    const baseQuery = supabase
      .from("classes")
      .select("id, school_id, created_by")
      .eq("school_id", schoolId);

    const { data: cls } = isUuid(normalized)
      ? await baseQuery.eq("id", normalized).maybeSingle()
      : await baseQuery.ilike("code", normalized).limit(1).maybeSingle();

    if (!cls) return false;
    if (isAdmin || cls.created_by === userId) return true;

    const checks: Promise<boolean>[] = [];
    if (isTeacher) {
      checks.push(
        Promise.resolve(
          supabase
            .from("teacher_classes")
            .select("id")
            .eq("class_id", cls.id)
            .eq("teacher_id", userId)
            .eq("school_id", schoolId)
            .maybeSingle()
        ).then(({ data }) => Boolean(data))
      );
    }
    if (isStudent) {
      checks.push(
        Promise.resolve(
          supabase
            .from("class_members")
            .select("id")
            .eq("class_id", cls.id)
            .eq("student_id", userId)
            .eq("school_id", schoolId)
            .eq("status", "active")
            .maybeSingle()
        ).then(({ data }) => Boolean(data))
      );
    }

    if (checks.length === 0) return false;
    const results = await Promise.all(checks);
    return results.some(Boolean);
  }
);

export async function canAccessClass(
  user: AuthenticatedUserContext,
  classIdOrCode: string
): Promise<boolean> {
  if (!user.schoolId || !classIdOrCode.trim()) return false;
  return canAccessClassCached(
    user.id,
    user.schoolId,
    isSchoolAdmin(user),
    hasRole(user, "teacher"),
    hasRole(user, "student"),
    classIdOrCode.trim()
  );
}

export async function canManageExam(
  user: AuthenticatedUserContext,
  examId: string
): Promise<boolean> {
  if (!user.schoolId) return false;
  if (!hasRole(user, "teacher") && !isSchoolAdmin(user)) return false;

  const supabase = await createSupabaseServerClient();
  const { data: exam } = await supabase
    .from("exams")
    .select("id, school_id, owner_id")
    .eq("id", examId)
    .eq("school_id", user.schoolId)
    .maybeSingle();

  if (!exam) return false;
  return isSchoolAdmin(user) || exam.owner_id === user.id;
}

export async function canAccessAssignment(
  user: AuthenticatedUserContext,
  assignmentId: string
): Promise<boolean> {
  if (!user.schoolId) return false;
  const supabase = await createSupabaseServerClient();

  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, school_id, class_id, teacher_id, status")
    .eq("id", assignmentId)
    .eq("school_id", user.schoolId)
    .maybeSingle();

  if (!assignment) return false;

  if (isSchoolAdmin(user)) return true;

  if (hasRole(user, "teacher")) {
    if (assignment.class_id) {
      return canAccessClass(user, assignment.class_id);
    }
    return assignment.teacher_id === user.id;
  }

  if (hasRole(user, "student") && ["published", "closed"].includes(assignment.status)) {
    const { data: classMemberships } = await supabase
      .from("class_members")
      .select("class_id")
      .eq("student_id", user.id)
      .eq("school_id", user.schoolId)
      .eq("status", "active");

    const classIds = (classMemberships ?? []).map((m) => m.class_id);
    if (classIds.length === 0) return false;

    if (assignment.class_id && !classIds.includes(assignment.class_id)) {
      return false;
    }

    const { data: allTargets } = await supabase
      .from("assignment_targets")
      .select("target_type, class_id, student_id, group_id")
      .eq("assignment_id", assignmentId);

    if (!allTargets || allTargets.length === 0) {
      return Boolean(assignment.class_id && classIds.includes(assignment.class_id));
    }

    const groupIds = allTargets
      .filter((t) => t.target_type === "group" && t.group_id)
      .map((t) => t.group_id as string);

    let studentGroupIds = new Set<string>();
    if (groupIds.length > 0) {
      const { data: groupMembers } = await supabase
        .from("class_study_group_members")
        .select("group_id")
        .eq("student_id", user.id)
        .in("group_id", groupIds);
      studentGroupIds = new Set((groupMembers ?? []).map((g) => g.group_id));
    }

    return allTargets.some(
      (t) =>
        (t.target_type === "student" && t.student_id === user.id) ||
        (t.target_type === "class" && t.class_id && classIds.includes(t.class_id)) ||
        (t.target_type === "group" && t.group_id && studentGroupIds.has(t.group_id))
    );
  }

  return false;
}
