import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { loadDraftForClass } from "@/lib/classes/draft-persistence";
import { CreateImportClient } from "@/components/teacher/create-import-client";

export default async function TeacherClassImportAssignmentPage({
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
    <CreateImportClient
      classCode={meta.code}
      className={meta.name}
      initialDraft={
        initialDraft?.creationMode === "interactive_import" ? initialDraft : null
      }
    />
  );
}
