"use server";

import { revalidatePath } from "next/cache";
import { canAccessAssignment, requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function toggleAssignmentStatusAction(
  classParam: string,
  assignmentId: string,
  nextStatus: "published" | "closed"
) {
  const user = await requireTeacherUser();
  const [{ meta }, allowed, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    canAccessAssignment(user, assignmentId),
    createSupabaseServerClient(),
  ]);

  if (!allowed) {
    return { error: "Bạn không có quyền thay đổi bài tập này." };
  }

  const { error } = await supabase
    .from("assignments")
    .update({ status: nextStatus })
    .eq("id", assignmentId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!);

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/teacher/classes/${meta.code}/assignments/${assignmentId}`);
  revalidatePath(`/teacher/classes/${meta.code}/assignments`);
  return { ok: true };
}

export async function releaseAssignmentResultsAction(
  classParam: string,
  assignmentId: string
) {
  const user = await requireTeacherUser();
  const [{ meta }, allowed, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    canAccessAssignment(user, assignmentId),
    createSupabaseServerClient(),
  ]);

  if (!allowed) {
    return { error: "Bạn không có quyền công bố điểm bài tập này." };
  }

  const { error } = await supabase
    .from("assignments")
    .update({
      results_released: true,
      result_release_mode: "immediate",
    })
    .eq("id", assignmentId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!);

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/teacher/classes/${meta.code}/assignments/${assignmentId}`);
  return { ok: true };
}
