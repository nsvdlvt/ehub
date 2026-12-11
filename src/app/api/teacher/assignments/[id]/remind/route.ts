import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessAssignment, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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

    const admin = createSupabaseAdminClient();
    const dueLabel = assignment.due_at
      ? ` (Hạn nộp: ${new Date(assignment.due_at).toLocaleString("vi-VN")})`
      : "";
    const { data: notif, error: notifErr } = await admin
      .from("notifications")
      .insert({
        school_id: user.schoolId,
        actor_id: user.id,
        type: "assignment_reminder",
        title: `Nhắc nhở: ${assignment.title}`,
        body:
          customMessage ||
          `Vui lòng hoàn thành bài thi được giao "${assignment.title}"${dueLabel}.`,
        link: `/student/assignments/${assignment.id}`,
      })
      .select("id")
      .single();

    if (notifErr || !notif) {
      return NextResponse.json(
        { error: notifErr?.message ?? "Không thể tạo lời nhắc" },
        { status: 400 }
      );
    }

    await admin.from("user_notifications").insert(
      studentIds.map((studentId) => ({
        school_id: user.schoolId!,
        notification_id: notif.id,
        user_id: studentId,
      }))
    );

    return NextResponse.json({ sentCount: studentIds.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
