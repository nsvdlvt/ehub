import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessAssignment, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: assignmentId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    if (!(await canAccessAssignment(user, assignmentId))) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập bài thi này" }, { status: 403 });
    }

    const body = await request.json();
    const studentIds = Array.isArray(body.studentIds)
      ? (body.studentIds as string[])
      : [];
    const customMessage = String(body.message ?? "").trim();

    if (studentIds.length === 0) {
      return NextResponse.json({ error: "Vui lòng chọn ít nhất một học sinh để nhắc nhở" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: assignment } = await supabase
      .from("assignments")
      .select("id, title, due_at")
      .eq("id", assignmentId)
      .eq("school_id", user.schoolId)
      .single();

    if (!assignment) {
      return NextResponse.json({ error: "Không tìm thấy bài thi" }, { status: 404 });
    }

    const { data: rpcRes, error: rpcErr } = await supabase.rpc(
      "teacher_send_assignment_reminder",
      {
        p_assignment_id: assignment.id,
        p_student_ids: studentIds,
        p_message: customMessage || null,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { error: rpcErr.message ?? "Không thể tạo lời nhắc" },
        { status: 400 }
      );
    }

    const parsed = (rpcRes ?? {}) as { ok?: boolean; sentCount?: number; error?: string };
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error ?? "Không thể tạo lời nhắc" },
        { status: 400 }
      );
    }

    return NextResponse.json({ sentCount: parsed.sentCount ?? studentIds.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
