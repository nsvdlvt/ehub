import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createClassSchema } from "@/lib/validations/schemas";
import { generateShortClassCode } from "@/lib/classes/code";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createClassSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu lớp học không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();

    let resolvedCode = parsed.data.code?.trim().toUpperCase() || "";
    if (!resolvedCode) {
      for (let attempt = 0; attempt < 15; attempt += 1) {
        const candidate = generateShortClassCode(5);
        const { data: existing } = await supabase
          .from("classes")
          .select("id")
          .eq("school_id", user.schoolId)
          .ilike("code", candidate)
          .limit(1)
          .maybeSingle();
        if (!existing) {
          resolvedCode = candidate;
          break;
        }
      }
      if (!resolvedCode) {
        resolvedCode = generateShortClassCode(6);
      }
    }

    const { data: createdClass, error: classErr } = await supabase
      .from("classes")
      .insert({
        school_id: user.schoolId,
        school_year_id: parsed.data.schoolYearId,
        grade_id: parsed.data.gradeId || null,
        name: parsed.data.name,
        code: resolvedCode,
        room: parsed.data.room || null,
        description: parsed.data.description || null,
        created_by: user.id,
      })
      .select("*")
      .single();

    if (classErr || !createdClass) {
      return NextResponse.json(
        { error: classErr?.message ?? "Không thể tạo lớp học" },
        { status: 400 }
      );
    }

    await supabase.from("teacher_classes").insert({
      school_id: user.schoolId,
      teacher_id: user.id,
      class_id: createdClass.id,
      subject_id: parsed.data.subjectId || null,
      is_homeroom: true,
    });

    await supabase.from("audit_logs").insert({
      school_id: user.schoolId,
      actor_id: user.id,
      action: "class.created",
      entity_type: "class",
      entity_id: createdClass.id,
      metadata: { name: createdClass.name, code: createdClass.code },
    });

    return NextResponse.json({ class: createdClass }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
