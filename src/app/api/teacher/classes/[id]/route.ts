import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateClassSettingsSchema } from "@/lib/validations/schemas";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: classId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }
    if (!(await canAccessClass(user, classId))) {
      return NextResponse.json({ error: "Bạn không có quyền quản lý lớp học này" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateClassSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu cập nhật lớp học không hợp lệ" },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.code !== undefined) updates.code = parsed.data.code.toUpperCase();
    if (parsed.data.room !== undefined) updates.room = parsed.data.room || null;
    if (parsed.data.description !== undefined)
      updates.description = parsed.data.description || null;
    if (parsed.data.allowSelfJoin !== undefined)
      updates.allow_self_join = parsed.data.allowSelfJoin;
    if (parsed.data.isArchived !== undefined) updates.is_archived = parsed.data.isArchived;
    if (parsed.data.schoolYearId !== undefined)
      updates.school_year_id = parsed.data.schoolYearId;
    if (parsed.data.gradeId !== undefined) updates.grade_id = parsed.data.gradeId;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "Không có thay đổi nào để cập nhật" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: updatedClass, error } = await supabase
      .from("classes")
      .update(updates)
      .eq("id", classId)
      .eq("school_id", user.schoolId)
      .select("*")
      .single();

    if (error || !updatedClass) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể cập nhật cài đặt lớp học" },
        { status: 400 }
      );
    }

    await supabase.from("audit_logs").insert({
      school_id: user.schoolId,
      actor_id: user.id,
      action: "class.updated",
      entity_type: "class",
      entity_id: classId,
      metadata: { fields: Object.keys(updates) },
    });

    return NextResponse.json({ class: updatedClass });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
