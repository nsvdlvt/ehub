import { notFound, redirect } from "next/navigation";
import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { DocumentReviewClient } from "@/components/teacher/document-review-client";

export default async function TeacherClassDocumentReviewPage({
  params,
}: {
  params: Promise<{ id: string; draftId: string }>;
}) {
  const { id: classParam, draftId } = await params;
  const { user, meta } = await loadClassAssignmentCreateContext(classParam);
  const draft = await loadDraftForClass(user, meta.id, draftId);

  if (!draft) notFound();
  if (draft.creationMode !== "original_document") {
    redirect(`/teacher/classes/${meta.code}/assignments/create/${draftId}/review`);
  }

  return (
    <DocumentReviewClient
      classCode={meta.code}
      className={meta.name}
      draft={draft}
    />
  );
}
