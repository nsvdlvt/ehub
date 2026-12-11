import { notFound, redirect } from "next/navigation";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LegacyStudentClassExamDetailRedirect({
  params,
}: {
  params: Promise<{ id: string; examId: string }>;
}) {
  const { id: classParam, examId } = await params;
  const user = await requireStudentUser();
  const [{ meta }, supabase] = await Promise.all([
    loadStudentClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);

  const { data: byAssign } = await supabase
    .from("assignments")
    .select("id")
    .eq("id", examId)
    .eq("class_id", meta.id)
    .maybeSingle();

  if (byAssign) {
    redirect(`/student/classes/${meta.code}/assignments/${byAssign.id}`);
  }

  const { data: byExam } = await supabase
    .from("assignments")
    .select("id")
    .eq("exam_id", examId)
    .eq("class_id", meta.id)
    .in("status", ["published", "closed"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!byExam) notFound();
  redirect(`/student/classes/${meta.code}/assignments/${byExam.id}`);
}
