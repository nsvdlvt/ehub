import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createExamSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Thông tin đề thi không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.classId && !(await canAccessClass(user, parsed.data.classId))) {
      return NextResponse.json(
        { error: "Bạn không có quyền tạo đề thi cho lớp học này." },
        { status: 403 }
      );
    }

    const supabase = await createSupabaseServerClient();

    const { data: exam, error: examErr } = await supabase
      .from("exams")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
        class_id: parsed.data.classId || null,
        title: parsed.data.title,
        description: parsed.data.description || null,
        instructions: parsed.data.instructions || null,
        subject_id: parsed.data.subjectId || null,
        grade_id: parsed.data.gradeId || null,
        default_duration_minutes: parsed.data.defaultDurationMinutes,
        question_bank_tags: parsed.data.questionBankTags ?? [],
        status: "draft",
      })
      .select("*")
      .single();

    if (examErr || !exam) {
      return NextResponse.json(
        { error: examErr?.message ?? "Không thể tạo đề thi" },
        { status: 400 }
      );
    }

    const { data: version, error: verErr } = await supabase
      .from("exam_versions")
      .insert({
        school_id: user.schoolId,
        exam_id: exam.id,
        version_number: 1,
        title: exam.title,
        instructions: exam.instructions,
        total_points: 0,
        is_locked: false,
        created_by: user.id,
      })
      .select("*")
      .single();

    if (verErr || !version) {
      return NextResponse.json(
        { error: verErr?.message ?? "Không thể khởi tạo phiên bản đề thi" },
        { status: 400 }
      );
    }

    await supabase
      .from("exams")
      .update({ current_version_id: version.id })
      .eq("id", exam.id);

    await supabase.from("audit_logs").insert({
      school_id: user.schoolId,
      actor_id: user.id,
      action: "exam.created",
      entity_type: "exam",
      entity_id: exam.id,
      metadata: { title: exam.title },
    });

    return NextResponse.json({ exam: { ...exam, current_version_id: version.id } }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
