import { redirect } from "next/navigation";
import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import { listDraftsForClass } from "@/lib/classes/draft-persistence";
import { CreateModeSelectionClient } from "@/components/teacher/create-mode-selection-client";

export default async function TeacherClassAssignmentCreatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ examId?: string; kind?: string }>;
}) {
  const { id: classParam } = await params;
  const { examId } = await searchParams;
  const { user, meta } = await loadClassAssignmentCreateContext(classParam);

  if (examId) {
    redirect(
      `/teacher/classes/${meta.code}/assignments/create/manual?examId=${encodeURIComponent(examId)}`
    );
  }

  const drafts = await listDraftsForClass(user, meta.id);

  return (
    <CreateModeSelectionClient
      classCode={meta.code}
      className={meta.name}
      subjectName={meta.subjectNames.length > 0 ? meta.subjectNames.join(", ") : null}
      academicYear={meta.schoolYearName || null}
      recentDrafts={drafts}
    />
  );
}
