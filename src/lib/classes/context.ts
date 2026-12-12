import { cache } from "react";
import { notFound } from "next/navigation";
import { canAccessClass } from "@/lib/permissions/rbac";
import { isUuid } from "@/lib/classes/code";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClassSidebarContext } from "@/lib/navigation/nav-items";
import { loadClassTeacherDisplay } from "@/lib/classes/teacher-display";
import type { AuthenticatedUserContext } from "@/types/database";

export const resolveClassByParam = cache(async function resolveClassByParam(
  schoolId: string,
  classIdOrCode: string
) {
  const normalized = decodeURIComponent(classIdOrCode).trim();
  if (!normalized) return null;

  const supabase = await createSupabaseServerClient();
  const baseQuery = supabase
    .from("classes")
    .select(
      "id, name, code, room, description, allow_self_join, is_archived, school_year_id, grade_id, school_year:school_years(name), grade:grades(name)"
    )
    .eq("school_id", schoolId);

  const { data } = isUuid(normalized)
    ? await baseQuery.eq("id", normalized).maybeSingle()
    : await baseQuery.ilike("code", normalized).limit(1).maybeSingle();

  return data;
});

export interface LoadedClassMeta {
  id: string;
  name: string;
  code: string;
  room: string | null;
  description: string | null;
  allowSelfJoin: boolean;
  isArchived: boolean;
  schoolYearId: string;
  schoolYearName: string;
  gradeId: string | null;
  gradeName: string | null;
  subjectNames: string[];
  sidebar: ClassSidebarContext;
}

export const loadTeacherClassMeta = cache(async function loadTeacherClassMeta(
  user: AuthenticatedUserContext,
  classIdOrCode: string
): Promise<{
  meta: LoadedClassMeta;
  badges: { pendingAssignments: number; announcements: number };
}> {
  const schoolId = user.schoolId;
  if (!schoolId) notFound();

  const [cls, hasAccess] = await Promise.all([
    resolveClassByParam(schoolId, classIdOrCode),
    canAccessClass(user, classIdOrCode),
  ]);
  if (!cls || !hasAccess) {
    notFound();
  }

  const classId = cls.id;
  const supabase = await createSupabaseServerClient();

  const [
    { data: teacherLinks },
    { data: classAssignments },
    { count: annCount },
    teacherDisplay,
  ] = await Promise.all([
    supabase
      .from("teacher_classes")
      .select("subject:subjects(name)")
      .eq("class_id", classId)
      .eq("school_id", schoolId),
    supabase
      .from("assignments")
      .select("id")
      .eq("class_id", classId)
      .eq("school_id", schoolId),
    supabase
      .from("class_announcements")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId)
      .eq("school_id", schoolId),
    loadClassTeacherDisplay(cls.id),
  ]);

  const sy = Array.isArray(cls.school_year) ? cls.school_year[0] : cls.school_year;
  const gr = Array.isArray(cls.grade) ? cls.grade[0] : cls.grade;
  const subjectNames = Array.from(
    new Set(
      (teacherLinks ?? [])
        .map((l) => {
          const s = Array.isArray(l.subject) ? l.subject[0] : l.subject;
          return s?.name;
        })
        .filter((n): n is string => Boolean(n))
    )
  );

  const assignmentIds = (classAssignments ?? []).map((a) => a.id);
  let pendingGradingCount = 0;
  if (assignmentIds.length > 0) {
    const { count } = await supabase
      .from("exam_attempts")
      .select("id", { count: "exact", head: true })
      .in("assignment_id", assignmentIds)
      .in("status", ["submitted", "auto_submitted"]);
    pendingGradingCount = count ?? 0;
  }

  const schoolYearLabel = sy?.name ?? "Chưa gắn năm học";
  const subjectLabel =
    subjectNames.length > 0 ? subjectNames.join(", ") : gr?.name ?? "Lớp học tổng hợp";

  return {
    meta: {
      id: cls.id,
      name: cls.name,
      code: cls.code,
      room: cls.room,
      description: cls.description,
      allowSelfJoin: Boolean(cls.allow_self_join),
      isArchived: Boolean(cls.is_archived),
      schoolYearId: cls.school_year_id,
      schoolYearName: schoolYearLabel,
      gradeId: cls.grade_id,
      gradeName: gr?.name ?? null,
      subjectNames,
      sidebar: {
        classId: cls.code,
        name: cls.name,
        code: cls.code,
        subjectLabel,
        schoolYearLabel,
        ...teacherDisplay,
        backHref: "/teacher/classes",
      },
    },
    badges: {
      pendingAssignments: pendingGradingCount,
      announcements: annCount ?? 0,
    },
  };
});

export const loadStudentClassMeta = cache(async function loadStudentClassMeta(
  user: AuthenticatedUserContext,
  classIdOrCode: string
): Promise<{
  meta: LoadedClassMeta;
  badges: {
    incompleteAssignments: number;
    unreadAnnouncements: number;
  };
}> {
  const schoolId = user.schoolId;
  if (!schoolId) notFound();

  const [cls, hasAccess] = await Promise.all([
    resolveClassByParam(schoolId, classIdOrCode),
    canAccessClass(user, classIdOrCode),
  ]);
  if (!cls || !hasAccess) {
    notFound();
  }

  const classId = cls.id;
  const supabase = await createSupabaseServerClient();

  const [
    { data: directory },
    { data: publishedAssignments },
    { data: studentStatuses },
    { count: annCount },
  ] = await Promise.all([
    supabase.rpc("get_class_members_directory", { p_class_id: classId }),
    supabase
      .from("assignments")
      .select("id, assignment_kind")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "published"),
    supabase
      .from("assignment_student_status")
      .select("assignment_id, status")
      .eq("student_id", user.id),
    supabase
      .from("class_announcements")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId)
      .eq("school_id", schoolId),
  ]);

  const sy = Array.isArray(cls.school_year) ? cls.school_year[0] : cls.school_year;
  const gr = Array.isArray(cls.grade) ? cls.grade[0] : cls.grade;
  const dirTeachers = ((
    directory as {
      teachers?: Array<{
        subject_name?: string | null;
        full_name?: string | null;
        avatar_url?: string | null;
        is_homeroom?: boolean;
      }>;
    } | null
  )?.teachers ?? []);

  const primaryTeacher = dirTeachers.find((t) => t.is_homeroom) ?? dirTeachers[0];

  const subjectNames = Array.from(
    new Set(
      dirTeachers
        .map((t) => t.subject_name)
        .filter((n): n is string => Boolean(n))
    )
  );

  const completedIds = new Set(
    (studentStatuses ?? [])
      .filter((s) => ["submitted", "graded"].includes(s.status))
      .map((s) => s.assignment_id)
  );

  let incompleteAssignments = 0;
  for (const item of publishedAssignments ?? []) {
    if (!completedIds.has(item.id)) {
      incompleteAssignments += 1;
    }
  }

  const schoolYearLabel = sy?.name ?? "Đang hoạt động";
  const subjectLabel =
    subjectNames.length > 0 ? subjectNames.join(", ") : gr?.name ?? "Lớp học";

  return {
    meta: {
      id: cls.id,
      name: cls.name,
      code: cls.code,
      room: cls.room,
      description: cls.description,
      allowSelfJoin: Boolean(cls.allow_self_join),
      isArchived: Boolean(cls.is_archived),
      schoolYearId: cls.school_year_id,
      schoolYearName: schoolYearLabel,
      gradeId: cls.grade_id,
      gradeName: gr?.name ?? null,
      subjectNames,
      sidebar: {
        classId: cls.code,
        name: cls.name,
        code: cls.code,
        subjectLabel,
        schoolYearLabel,
        teacherName: primaryTeacher?.full_name ?? null,
        teacherAvatarUrl: primaryTeacher?.avatar_url ?? null,
        backHref: "/student/classes",
      },
    },
    badges: {
      incompleteAssignments,
      unreadAnnouncements: annCount ?? 0,
    },
  };
});
