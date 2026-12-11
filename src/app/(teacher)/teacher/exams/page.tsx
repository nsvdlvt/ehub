import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ExamsListClient, type TeacherExamRow } from "@/components/teacher/exams-list-client";

export default async function TeacherExamsPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [{ data: examRows }, { data: subjects }] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, title, description, status, default_duration_minutes, total_points, subject_id, current_version_id, updated_at, subject:subjects(name), grade:grades(name)"
      )
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .eq("is_archived", false)
      .order("updated_at", { ascending: false }),
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("name"),
  ]);

  const versionIds = (examRows ?? [])
    .map((e) => e.current_version_id)
    .filter((v): v is string => Boolean(v));

  const counts = new Map<string, number>();
  if (versionIds.length > 0) {
    const { data: qRows } = await supabase
      .from("questions")
      .select("exam_version_id")
      .in("exam_version_id", versionIds);
    for (const q of qRows ?? []) {
      counts.set(q.exam_version_id, (counts.get(q.exam_version_id) ?? 0) + 1);
    }
  }

  const exams: TeacherExamRow[] = (examRows ?? []).map((row) => {
    const subj = Array.isArray(row.subject) ? row.subject[0] : row.subject;
    const gr = Array.isArray(row.grade) ? row.grade[0] : row.grade;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      default_duration_minutes: row.default_duration_minutes,
      total_points: Number(row.total_points ?? 0),
      subject_id: row.subject_id,
      subject_name: subj?.name ?? null,
      grade_name: gr?.name ?? null,
      question_count: row.current_version_id
        ? (counts.get(row.current_version_id) ?? 0)
        : 0,
      updated_at: row.updated_at,
    };
  });

  return <ExamsListClient exams={exams} subjects={subjects ?? []} />;
}
