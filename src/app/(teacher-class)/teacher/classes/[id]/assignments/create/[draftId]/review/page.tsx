import { notFound, redirect } from "next/navigation";
import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { InteractiveReviewClient } from "@/components/teacher/interactive-review-client";

export default async function TeacherClassInteractiveReviewPage({
  params,
}: {
  params: Promise<{ id: string; draftId: string }>;
}) {
  const { id: classParam, draftId } = await params;
  const { user, meta } = await loadClassAssignmentCreateContext(classParam);
  const draft = await loadDraftForClass(user, meta.id, draftId);

  if (!draft) notFound();
  if (draft.creationMode === "original_document") {
    redirect(`/teacher/classes/${meta.code}/assignments/create/${draftId}/document-review`);
  }

  return (
    <InteractiveReviewClient
      classCode={meta.code}
      className={meta.name}
      initialDraft={draft}
    />
  );
}
