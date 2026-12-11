import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const noteSchema = z.object({
  note: z.string().trim().min(2, "Ghi chú không được để trống").max(2000),
  isSharedWithStudent: z.boolean().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; studentId: string }> }
) {
  try {
    const { id: classId, studentId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }
    if (!(await canAccessClass(user, classId))) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = noteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Ghi chú không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: note, error } = await supabase
      .from("student_teacher_notes")
      .insert({
        school_id: user.schoolId,
        class_id: classId,
        student_id: studentId,
        teacher_id: user.id,
        note: parsed.data.note,
        is_shared_with_student: parsed.data.isSharedWithStudent,
      })
      .select("*, teacher:profiles!student_teacher_notes_teacher_id_fkey(full_name)")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ note }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; studentId: string }> }
) {
  try {
    const { id: classId, studentId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }
    if (!(await canAccessClass(user, classId))) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const noteId = searchParams.get("noteId");
    if (!noteId) {
      return NextResponse.json({ error: "Thiếu mã ghi chú" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("student_teacher_notes")
      .delete()
      .eq("id", noteId)
      .eq("class_id", classId)
      .eq("student_id", studentId)
      .eq("school_id", user.schoolId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
