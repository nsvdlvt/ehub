import { notFound, redirect } from "next/navigation";
import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ImportReviewWorkspace } from "@/components/teacher/import-review-workspace";

export default async function TeacherClassReviewAssignmentPage({
  params,
}: {
  params: Promise<{ id: string; draftId: string }>;
}) {
  const { id: classParam, draftId } = await params;
  const { user, meta, students } = await loadClassAssignmentCreateContext(classParam);
  const draft = await loadDraftForClass(user, meta.id, draftId);

  if (!draft) notFound();
  if (draft.creationMode === "original_document") {
    redirect(
      `/teacher/classes/${meta.code}/assignments/create/${draftId}/document-review`
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: groups } = await supabase
    .from("class_study_groups")
    .select("id, name")
    .eq("class_id", meta.id)
    .order("name");

  return (
    <ImportReviewWorkspace
      initialDraft={draft}
      classCode={meta.code}
      studyGroups={groups ?? []}
      students={students}
    />
  );
}
