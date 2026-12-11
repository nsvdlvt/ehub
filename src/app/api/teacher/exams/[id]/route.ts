import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canManageExam, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    if (!(await canManageExam(user, id))) {
      return NextResponse.json({ error: "Không có quyền truy cập đề thi" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: exam } = await supabase
      .from("exams")
      .select("id, status")
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .single();

    if (!exam) {
      return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    }

    if (exam.status !== "draft") {
      return NextResponse.json(
        { error: "Chỉ có thể xóa đề thi ở trạng thái bản nháp. Hãy lưu trữ đề thi đã phát hành." },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("exams")
      .delete()
      .eq("id", id)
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
