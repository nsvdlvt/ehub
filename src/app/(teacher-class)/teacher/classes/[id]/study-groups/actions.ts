"use server";

import { revalidatePath } from "next/cache";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function createStudyGroupAction(classParam: string, name: string) {
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);

  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 80) {
    return { error: "Tên nhóm học tập phải từ 1 đến 80 ký tự." };
  }

  const { data: group, error } = await supabase
    .from("class_study_groups")
    .insert({
      school_id: user.schoolId!,
      class_id: meta.id,
      name: cleanName,
      created_by: user.id,
    })
    .select("id, name, created_at")
    .single();

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/teacher/classes/${meta.code}/study-groups`);
  return { group };
}

export async function renameStudyGroupAction(
  classParam: string,
  groupId: string,
  name: string
) {
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);

  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 80) {
    return { error: "Tên nhóm học tập phải từ 1 đến 80 ký tự." };
  }

  const { error } = await supabase
    .from("class_study_groups")
    .update({ name: cleanName })
    .eq("id", groupId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!);

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/teacher/classes/${meta.code}/study-groups`);
  return { ok: true };
}

export async function deleteStudyGroupAction(classParam: string, groupId: string) {
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);

  const { error } = await supabase
    .from("class_study_groups")
    .delete()
    .eq("id", groupId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!);

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/teacher/classes/${meta.code}/study-groups`);
  return { ok: true };
}

export async function setStudyGroupMembersAction(
  classParam: string,
  groupId: string,
  studentIds: string[]
) {
  const user = await requireTeacherUser();
  const [{ meta }, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);

  // Verify group belongs to class
  const { data: group } = await supabase
    .from("class_study_groups")
    .select("id")
    .eq("id", groupId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!group) {
    return { error: "Không tìm thấy nhóm học tập." };
  }

  // Verify studentIds are active class members
  const { data: validMembers } = await supabase
    .from("class_members")
    .select("student_id")
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId!)
    .eq("status", "active");

  const validSet = new Set((validMembers ?? []).map((m) => m.student_id));
  const targetIds = Array.from(new Set(studentIds.filter((id) => validSet.has(id))));

  const { error: delError } = await supabase
    .from("class_study_group_members")
    .delete()
    .eq("group_id", groupId);

  if (delError) {
    return { error: delError.message };
  }

  if (targetIds.length > 0) {
    const { error: insError } = await supabase
      .from("class_study_group_members")
      .insert(targetIds.map((student_id) => ({ group_id: groupId, student_id })));
    if (insError) {
      return { error: insError.message };
    }
  }

  revalidatePath(`/teacher/classes/${meta.code}/study-groups`);
  return { ok: true, count: targetIds.length };
}
