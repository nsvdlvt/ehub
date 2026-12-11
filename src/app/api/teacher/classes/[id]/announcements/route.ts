import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const announcementSchema = z.object({
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(2).max(4000),
  isPinned: z.boolean().default(false),
});

export async function POST(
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
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = announcementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Thông báo không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: announcement, error } = await supabase
      .from("class_announcements")
      .insert({
        school_id: user.schoolId,
        class_id: classId,
        author_id: user.id,
        title: parsed.data.title,
        content: parsed.data.content,
        is_pinned: parsed.data.isPinned,
      })
      .select("*")
      .single();

    if (error || !announcement) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể đăng thông báo" },
        { status: 400 }
      );
    }

    // Notify active students in the class when service key is configured
    if (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY) {
      const admin = createSupabaseAdminClient();
      const { data: members } = await admin
        .from("class_members")
        .select("student_id")
        .eq("class_id", classId)
        .eq("school_id", user.schoolId)
        .eq("status", "active");

      if (members && members.length > 0) {
        const { data: clsRow } = await admin
          .from("classes")
          .select("code")
          .eq("id", classId)
          .maybeSingle();
        const classSlug = clsRow?.code ?? classId;
        const { data: notif } = await admin
          .from("notifications")
          .insert({
            school_id: user.schoolId,
            actor_id: user.id,
            type: "teacher_announcement",
            title: `Thông báo lớp học: ${parsed.data.title}`,
            body: parsed.data.content.slice(0, 180),
            link: `/student/classes/${classSlug}/announcements`,
          })
          .select("id")
          .single();

        if (notif) {
          await admin.from("user_notifications").insert(
            members.map((m) => ({
              school_id: user.schoolId!,
              notification_id: notif.id,
              user_id: m.student_id,
            }))
          );
        }
      }
    }

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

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
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này" }, { status: 403 });
    }

    const body = await request.json();
    const announcementId = typeof body.announcementId === "string" ? body.announcementId : "";
    const isPinned = typeof body.isPinned === "boolean" ? body.isPinned : undefined;

    if (!announcementId || isPinned === undefined) {
      return NextResponse.json({ error: "Dữ liệu cập nhật không hợp lệ" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: announcement, error } = await supabase
      .from("class_announcements")
      .update({ is_pinned: isPinned })
      .eq("id", announcementId)
      .eq("class_id", classId)
      .eq("school_id", user.schoolId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ announcement });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function DELETE(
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
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const announcementId = searchParams.get("announcementId");
    if (!announcementId) {
      return NextResponse.json({ error: "Thiếu mã thông báo" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("class_announcements")
      .delete()
      .eq("id", announcementId)
      .eq("class_id", classId)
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
