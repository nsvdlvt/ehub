import { notFound } from "next/navigation";
import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PublishDraftClient } from "@/components/teacher/publish-draft-client";

export default async function TeacherClassPublishDraftPage({
  params,
}: {
  params: Promise<{ id: string; draftId: string }>;
}) {
  const { id: classParam, draftId } = await params;
  const { user, meta, students } = await loadClassAssignmentCreateContext(classParam);
  const [draft, supabase] = await Promise.all([
    loadDraftForClass(user, meta.id, draftId),
    createSupabaseServerClient(),
  ]);

  if (!draft) notFound();

  const { data: studyGroupsRaw } = await supabase
    .from("class_study_groups")
    .select("id, name, members:class_study_group_members(student_id)")
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!)
    .order("name", { ascending: true });

  const studyGroups = (studyGroupsRaw ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    memberIds: Array.isArray(g.members)
      ? (g.members as Array<{ student_id: string }>).map((m) => m.student_id)
      : [],
  }));

  return (
    <PublishDraftClient
      classCode={meta.code}
      className={meta.name}
      draft={draft}
      studyGroups={studyGroups}
      classStudents={students}
    />
  );
}
