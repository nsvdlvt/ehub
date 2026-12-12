import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam, assignmentId } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const supabase = await createSupabaseServerClient();
  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, class_id, school_id")
    .eq("id", assignmentId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .maybeSingle();

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập trong lớp này" }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as {
    folderName?: string | null;
    audienceMode?: "all_class" | "selected_groups" | "selected_students";
    groupIds?: string[];
    studentIds?: string[];
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  if (body.folderName !== undefined) {
    const cleanFolder = body.folderName ? body.folderName.trim() : null;
    if (cleanFolder && cleanFolder.length > 80) {
      return NextResponse.json({ error: "Tên thư mục tối đa 80 ký tự" }, { status: 400 });
    }
    if (cleanFolder) {
      const { data: existingFolder } = await supabase
        .from("class_assignment_folders")
        .select("id")
        .eq("class_id", meta.id)
        .ilike("name", cleanFolder)
        .maybeSingle();
      if (!existingFolder) {
        await supabase.from("class_assignment_folders").insert({
          school_id: user.schoolId,
          class_id: meta.id,
          name: cleanFolder,
          created_by: user.id,
        });
      }
    }

    const { error } = await supabase
      .from("assignments")
      .update({ folder_name: cleanFolder || null })
      .eq("id", assignmentId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  if (body.audienceMode !== undefined) {
    const dbAudienceType =
      body.audienceMode === "all_class" ? "all_class" : "selected_groups";

    const { error: delTargetsErr } = await supabase
      .from("assignment_targets")
      .delete()
      .eq("assignment_id", assignmentId);
    if (delTargetsErr) {
      return NextResponse.json({ error: delTargetsErr.message }, { status: 400 });
    }

    if (body.audienceMode === "all_class") {
      const { error: insErr } = await supabase.from("assignment_targets").insert({
        school_id: user.schoolId,
        assignment_id: assignmentId,
        target_type: "class",
        class_id: meta.id,
      });
      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 400 });
      }
    } else if (body.audienceMode === "selected_groups") {
      const groupIds = Array.from(new Set(body.groupIds ?? [])).filter(Boolean);
      if (groupIds.length === 0) {
        return NextResponse.json(
          { error: "Vui lòng chọn ít nhất một nhóm học tập" },
          { status: 400 }
        );
      }
      const { data: validGroups } = await supabase
        .from("class_study_groups")
        .select("id")
        .eq("class_id", meta.id)
        .in("id", groupIds);

      const allowedIds = (validGroups ?? []).map((g) => g.id);
      if (allowedIds.length === 0) {
        return NextResponse.json({ error: "Nhóm học tập không hợp lệ" }, { status: 400 });
      }
      const { error: insErr } = await supabase.from("assignment_targets").insert(
        allowedIds.map((group_id) => ({
          school_id: user.schoolId!,
          assignment_id: assignmentId,
          target_type: "group",
          group_id,
        }))
      );
      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 400 });
      }
    } else if (body.audienceMode === "selected_students") {
      const studentIds = Array.from(new Set(body.studentIds ?? [])).filter(Boolean);
      if (studentIds.length === 0) {
        return NextResponse.json(
          { error: "Vui lòng chọn ít nhất một học sinh" },
          { status: 400 }
        );
      }
      const { data: validMembers } = await supabase
        .from("class_members")
        .select("student_id")
        .eq("class_id", meta.id)
        .eq("status", "active")
        .in("student_id", studentIds);

      const allowedIds = (validMembers ?? []).map((m) => m.student_id);
      if (allowedIds.length === 0) {
        return NextResponse.json({ error: "Học sinh được chọn không thuộc lớp này" }, { status: 400 });
      }
      const { error: insErr } = await supabase.from("assignment_targets").insert(
        allowedIds.map((student_id) => ({
          school_id: user.schoolId!,
          assignment_id: assignmentId,
          target_type: "student",
          student_id,
        }))
      );
      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 400 });
      }
    }

    const { error: updErr } = await supabase
      .from("assignments")
      .update({ audience_type: dbAudienceType })
      .eq("id", assignmentId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam, assignmentId } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const supabase = await createSupabaseServerClient();
  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, class_id, school_id, status")
    .eq("id", assignmentId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .maybeSingle();

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập" }, { status: 404 });
  }

  const { data: rpcRes, error: rpcErr } = await supabase.rpc(
    "teacher_delete_or_archive_assignment",
    { p_assignment_id: assignmentId }
  );

  if (rpcErr) {
    return NextResponse.json({ error: "Không thể xử lý yêu cầu xóa bài tập" }, { status: 500 });
  }

  const parsed = (rpcRes ?? {}) as {
    ok?: boolean;
    archived?: boolean;
    attemptCount?: number;
    message?: string;
    error?: string;
  };

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error ?? "Không thể xóa bài tập" },
      { status: 400 }
    );
  }

  if (parsed.archived) {
    return NextResponse.json({
      ok: true,
      archived: true,
      attemptCount: parsed.attemptCount ?? 0,
      message:
        parsed.message ??
        "Bài tập đã có lượt làm bài nên được lưu trữ để bảo toàn lịch sử học sinh.",
    });
  }

  return NextResponse.json({
    ok: true,
    deleted: true,
    message: "Đã xóa bài tập khỏi lớp.",
  });
}
