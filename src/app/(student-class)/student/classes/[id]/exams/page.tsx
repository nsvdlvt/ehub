import { redirect } from "next/navigation";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";

export default async function LegacyStudentClassExamsRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classParam } = await params;
  const user = await requireStudentUser();
  const { meta } = await loadStudentClassMeta(user, classParam);
  redirect(`/student/classes/${meta.code}/assignments`);
}
