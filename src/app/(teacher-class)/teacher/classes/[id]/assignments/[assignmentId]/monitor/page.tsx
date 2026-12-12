import { redirect } from "next/navigation";

export default async function TeacherClassAssignmentMonitorPage({
  params,
}: {
  params: Promise<{ id: string; assignmentId: string }>;
}) {
  const { id, assignmentId } = await params;
  redirect(`/teacher/classes/${encodeURIComponent(id)}/assignments/${encodeURIComponent(assignmentId)}`);
}
