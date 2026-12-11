import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { CreateDocumentClient } from "@/components/teacher/create-document-client";

export default async function TeacherClassDocumentAssignmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ draftId?: string }>;
}) {
  const { id: classParam } = await params;
  const { draftId } = await searchParams;
  const { user, meta } = await loadClassAssignmentCreateContext(classParam);

  const initialDraft = draftId
    ? await loadDraftForClass(user, meta.id, draftId)
    : null;

  return (
    <CreateDocumentClient
      classCode={meta.code}
      className={meta.name}
      initialDraft={
        initialDraft?.creationMode === "original_document" ? initialDraft : null
      }
    />
  );
}
