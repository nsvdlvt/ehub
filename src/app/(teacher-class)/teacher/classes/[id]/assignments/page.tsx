import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ClassAssignmentsClient,
  type TeacherAssignmentRow,
  type TeacherClassGroupOption,
  type TeacherClassStudentOption,
} from "@/components/teacher/class-assignments-client";
import {
  formatFractionAsDecimal,
  storedScore,
  type RationalScore,
} from "@/features/grading/rational";

export default async function TeacherClassAssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ selected?: string }>;
}) {
  const [{ id: classParam }, query] = await Promise.all([params, searchParams]);
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const [
    { data: rawAssignments },
    { data: memberRows },
    { data: studyGroupRows },
    { data: folderRows },
    { data: draftRows },
  ] = await Promise.all([
    supabase
      .from("assignments")
      .select(
        "id, title, description, instructions, folder_name, assignment_kind, assignment_mode, status, starts_at, due_at, duration_minutes, is_timed, max_attempts, scoring_method, audience_type, password_enabled, prevent_answer_review, student_result_permission, result_release_mode, result_visibility, fullscreen_monitoring, created_at, published_at, exam_version_id, exam:exams(total_points)"
      )
      .eq("school_id", schoolId)
      .eq("class_id", classId)
      .neq("status", "archived")
      .order("created_at", { ascending: false }),
    supabase
      .from("class_members")
      .select("student_id, student:profiles!class_members_student_id_fkey(id, full_name, email)")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "active"),
    supabase
      .from("class_study_groups")
      .select("id, name, class_study_group_members(student_id)")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("name"),
    supabase
      .from("class_assignment_folders")
      .select("id, name")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("assignment_drafts")
      .select("id, title, creation_mode, status, published_assignment_id, updated_at")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .eq("status", "draft")
      .order("updated_at", { ascending: false }),
  ]);

  const activeStudents: TeacherClassStudentOption[] = [];
  const activeStudentIdSet = new Set<string>();
  for (const row of memberRows ?? []) {
    activeStudentIdSet.add(row.student_id);
    const stu = Array.isArray(row.student) ? row.student[0] : row.student;
    activeStudents.push({
      id: row.student_id,
      fullName: stu?.full_name ?? "Học sinh",
      email: stu?.email ?? "",
    });
  }
  activeStudents.sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));

  const studyGroups: TeacherClassGroupOption[] = (studyGroupRows ?? []).map((g) => {
    const gm = Array.isArray(g.class_study_group_members)
      ? g.class_study_group_members
      : [];
    return {
      id: g.id,
      name: g.name,
      memberIds: gm
        .map((m) => m.student_id)
        .filter((sid) => activeStudentIdSet.has(sid)),
    };
  });
  const groupMemberMap = new Map(studyGroups.map((g) => [g.id, g.memberIds]));

  const assignmentsList = rawAssignments ?? [];
  const assignmentIds = assignmentsList.map((a) => a.id);

  const [{ data: targetRows }, { data: statusRows }, { data: metaRows }] =
    await Promise.all([
      assignmentIds.length
        ? supabase
            .from("assignment_targets")
            .select("assignment_id, target_type, class_id, student_id, group_id")
            .in("assignment_id", assignmentIds)
        : Promise.resolve({ data: null }),
      assignmentIds.length
        ? supabase
            .from("assignment_student_status")
            .select("assignment_id, student_id, status")
            .in("assignment_id", assignmentIds)
        : Promise.resolve({ data: null }),
      assignmentIds.length
        ? supabase.rpc("get_teacher_class_assignments_meta", {
            p_class_id: classId,
          })
        : Promise.resolve({ data: null }),
    ]);

  const targetsByAssignment = new Map<string, NonNullable<typeof targetRows>>();
  for (const t of targetRows ?? []) {
    const arr = targetsByAssignment.get(t.assignment_id) ?? [];
    arr.push(t);
    targetsByAssignment.set(t.assignment_id, arr);
  }

  const versionMaxMap = new Map<string, string>();
  const questionCountByVersion = new Map<string, number>();
  for (const m of (metaRows ?? []) as Array<{
    assignment_id: string;
    exam_version_id: string | null;
    maximum_exact: RationalScore | null;
    question_count: number | null;
  }>) {
    if (!m.exam_version_id) continue;
    if (m.maximum_exact) {
      versionMaxMap.set(
        m.exam_version_id,
        formatFractionAsDecimal(storedScore(m.maximum_exact, 0), 2)
      );
    }
    questionCountByVersion.set(m.exam_version_id, Number(m.question_count ?? 0));
  }

  const items: TeacherAssignmentRow[] = assignmentsList.map((a) => {
    const targets = targetsByAssignment.get(a.id) ?? [];
    const targetGroupIds = targets
      .filter((t) => t.target_type === "group" && t.group_id)
      .map((t) => t.group_id as string);
    const targetStudentIds = targets
      .filter((t) => t.target_type === "student" && t.student_id)
      .map((t) => t.student_id as string);

    const hasClassTarget =
      a.audience_type !== "selected_groups" &&
      (targets.length === 0 || targets.some((t) => t.target_type === "class"));

    const assignedStudents = new Set<string>();
    if (hasClassTarget) {
      for (const sid of activeStudentIdSet) assignedStudents.add(sid);
    } else {
      for (const gid of targetGroupIds) {
        for (const sid of groupMemberMap.get(gid) ?? []) assignedStudents.add(sid);
      }
      for (const sid of targetStudentIds) {
        if (activeStudentIdSet.has(sid)) assignedStudents.add(sid);
      }
    }

    const completedSet = new Set<string>();
    for (const st of statusRows ?? []) {
      if (
        st.assignment_id === a.id &&
        assignedStudents.has(st.student_id) &&
        (st.status === "submitted" || st.status === "graded")
      ) {
        completedSet.add(st.student_id);
      }
    }

    const examObj = Array.isArray(a.exam) ? a.exam[0] : a.exam;
    const maxScoreLabel = a.exam_version_id
      ? versionMaxMap.get(a.exam_version_id) ?? String(examObj?.total_points ?? 10)
      : String(examObj?.total_points ?? 10);

    const audienceMode: "all_class" | "selected_groups" | "selected_students" = hasClassTarget
      ? "all_class"
      : targetStudentIds.length > 0 && targetGroupIds.length === 0
        ? "selected_students"
        : "selected_groups";

    return {
      id: a.id,
      title: a.title,
      description: a.description,
      instructions: a.instructions,
      folderName: a.folder_name ?? null,
      assignmentKind: a.assignment_kind,
      assignmentMode: a.assignment_mode,
      status: a.status,
      startsAt: a.starts_at,
      dueAt: a.due_at,
      durationMinutes: a.duration_minutes,
      isTimed: Boolean(a.is_timed),
      maxAttempts: a.max_attempts,
      scoringMethod: a.scoring_method,
      audienceMode,
      targetGroupIds,
      targetStudentIds,
      passwordEnabled: Boolean(a.password_enabled),
      preventAnswerReview: Boolean(a.prevent_answer_review),
      studentResultPermission: a.student_result_permission,
      resultReleaseMode: a.result_release_mode,
      resultVisibility: a.result_visibility,
      fullscreenMonitoring: Boolean(a.fullscreen_monitoring),
      createdAt: a.created_at,
      questionCount: a.exam_version_id
        ? (questionCountByVersion.get(a.exam_version_id) ?? 0)
        : 0,
      maxScoreLabel,
      submittedCount: completedSet.size,
      assignedCount: assignedStudents.size,
    };
  });

  // Merge persistent folders with any folder_name referenced by assignments
  const folderNamesSet = new Set<string>();
  const folderList: string[] = [];
  for (const f of folderRows ?? []) {
    const clean = f.name.trim();
    if (clean && !folderNamesSet.has(clean.toLowerCase())) {
      folderNamesSet.add(clean.toLowerCase());
      folderList.push(clean);
    }
  }
  for (const a of items) {
    const clean = (a.folderName ?? "").trim();
    if (clean && !folderNamesSet.has(clean.toLowerCase())) {
      folderNamesSet.add(clean.toLowerCase());
      folderList.push(clean);
    }
  }

  return (
    <ClassAssignmentsClient
      classId={classId}
      classCode={meta.code}
      className={meta.name}
      assignments={items}
      initialFolders={folderList}
      studyGroups={studyGroups}
      students={activeStudents}
      drafts={(draftRows ?? []).map((d) => ({
        id: d.id,
        title: d.title,
        creationMode: d.creation_mode,
        updatedAt: d.updated_at,
      }))}
      initialSelectedId={
        query.selected && items.some((a) => a.id === query.selected)
          ? query.selected
          : items[0]?.id ?? null
      }
    />
  );
}
