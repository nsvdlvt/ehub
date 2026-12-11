import { redirect } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";

export default async function LegacyTeacherClassExamCreateRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classParam } = await params;
  const user = await requireTeacherUser();
  const { meta } = await loadTeacherClassMeta(user, classParam);
  redirect(`/teacher/classes/${meta.code}/assignments/create`);
}
