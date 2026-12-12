import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatFractionAsDecimal, officialScore, storedScore } from "@/features/grading/rational";

function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam, assignmentId } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);
  const supabase = await createSupabaseServerClient();

  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, title, class_id, school_id, exam_version_id, audience_type, scoring_method, exam:exams(total_points)")
    .eq("id", assignmentId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .maybeSingle();

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập" }, { status: 404 });
  }

  const [{ data: members }, { data: targets }, { data: statuses }, { data: attempts }, { data: version }] =
    await Promise.all([
      supabase
        .from("class_members")
        .select("student_id, student:profiles!class_members_student_id_fkey(id, full_name, email)")
        .eq("class_id", meta.id)
        .eq("status", "active"),
      supabase
        .from("assignment_targets")
        .select("target_type, student_id, group_id")
        .eq("assignment_id", assignmentId),
      supabase
        .from("assignment_student_status")
        .select("student_id, status, attempts_used, official_exact, official_score, best_score, latest_attempt_id")
        .eq("assignment_id", assignmentId),
      supabase
        .from("exam_attempts")
        .select("id, student_id, attempt_number, status, total_score, max_score, earned_exact, maximum_exact, duration_seconds, submitted_at, focus_loss_count, fullscreen_exit_count")
        .eq("assignment_id", assignmentId)
        .order("attempt_number", { ascending: false }),
      assignment.exam_version_id
        ? supabase
            .from("exam_versions")
            .select("maximum_exact")
            .eq("id", assignment.exam_version_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const groupIds = (targets ?? [])
    .filter((t) => t.target_type === "group" && t.group_id)
    .map((t) => t.group_id as string);
  const directStudentIds = new Set(
    (targets ?? [])
      .filter((t) => t.target_type === "student" && t.student_id)
      .map((t) => t.student_id as string)
  );
  const hasClassTarget =
    assignment.audience_type !== "selected_groups" &&
    ((targets ?? []).length === 0 || (targets ?? []).some((t) => t.target_type === "class"));

  const groupStudentIds = new Set<string>();
  if (groupIds.length > 0) {
    const { data: gm } = await supabase
      .from("class_study_group_members")
      .select("student_id")
      .in("group_id", groupIds);
    for (const row of gm ?? []) groupStudentIds.add(row.student_id);
  }

  const roster = (members ?? []).filter(
    (m) => hasClassTarget || directStudentIds.has(m.student_id) || groupStudentIds.has(m.student_id)
  );

  const statusMap = new Map((statuses ?? []).map((s) => [s.student_id, s]));
  const attemptsByStudent = new Map<string, NonNullable<typeof attempts>>();
  for (const att of attempts ?? []) {
    const list = attemptsByStudent.get(att.student_id) ?? [];
    list.push(att);
    attemptsByStudent.set(att.student_id, list);
  }

  const examObj = Array.isArray(assignment.exam) ? assignment.exam[0] : assignment.exam;
  const maxFrac = version?.maximum_exact
    ? storedScore(version.maximum_exact, 0)
    : examObj?.total_points != null
      ? storedScore(null, Number(examObj.total_points))
      : null;
  const maxDisplay = maxFrac ? formatFractionAsDecimal(maxFrac, 2) : "10";

  const statusLabel: Record<string, string> = {
    not_started: "Chưa làm",
    in_progress: "Đang làm",
    submitted: "Đã nộp",
    auto_submitted: "Đã tự động nộp",
    grading: "Đang chấm",
    graded: "Đã có điểm",
  };

  const lines: string[] = [
    ["STT", "Họ và tên", "Email", "Trạng thái", "Số lần làm", "Điểm chính thức", "Điểm tối đa", "Thời lượng (giây)", "Ngày nộp", "Số lần rời màn hình"].join(","),
  ];

  roster.forEach((m, idx) => {
    const stu = Array.isArray(m.student) ? m.student[0] : m.student;
    const stRow = statusMap.get(m.student_id);
    const stuAttempts = attemptsByStudent.get(m.student_id) ?? [];
    const gradedFracs = stuAttempts
      .filter((a) => a.status === "graded")
      .map((a) => storedScore(a.earned_exact, a.total_score));

    const officialFrac = stRow?.official_exact
      ? storedScore(stRow.official_exact, 0)
      : gradedFracs.length > 0
        ? officialScore(gradedFracs, assignment.scoring_method)
        : null;

    const latestAttempt = stuAttempts[0];
    const leaveCount = stuAttempts.reduce(
      (sum, a) => sum + (a.focus_loss_count ?? 0) + (a.fullscreen_exit_count ?? 0),
      0
    );

    lines.push(
      [
        csvEscape(idx + 1),
        csvEscape(stu?.full_name ?? "Học sinh"),
        csvEscape(stu?.email ?? ""),
        csvEscape(statusLabel[stRow?.status ?? "not_started"] ?? stRow?.status ?? "Chưa làm"),
        csvEscape(stRow?.attempts_used ?? stuAttempts.length),
        csvEscape(officialFrac ? formatFractionAsDecimal(officialFrac, 2) : ""),
        csvEscape(maxDisplay),
        csvEscape(latestAttempt?.duration_seconds ?? ""),
        csvEscape(latestAttempt?.submitted_at ?? ""),
        csvEscape(leaveCount),
      ].join(",")
    );
  });

  const csvBody = "\uFEFF" + lines.join("\r\n");
  const safeFile = assignment.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60) || "assignment";

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ket-qua-${safeFile}.csv"`,
    },
  });
}
