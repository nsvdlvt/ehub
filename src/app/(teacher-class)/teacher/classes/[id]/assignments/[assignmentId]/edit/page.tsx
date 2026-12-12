import { notFound, redirect } from "next/navigation";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { ensureEditableDraftForAssignment } from "@/lib/classes/edit-draft-helper";

export default async function EditAssignment({
  params,
}: {
  params: Promise<{ id: string; assignmentId: string }>;
}) {
  const { id, assignmentId } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, allowed] = await Promise.all([
    loadTeacherClassMeta(user, id),
    canAccessAssignment(user, assignmentId),
  ]);
  if (!allowed) notFound();

  const result = await ensureEditableDraftForAssignment({
    user,
    classId: meta.id,
    classCode: meta.code,
    assignmentId,
  });

  if (!result) notFound();
  redirect(result.href);
}
