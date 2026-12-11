import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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
    const action = body.action as string;
    const supabase = await createSupabaseServerClient();

    if (action === "create_invite") {
      const code = `INV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const maxUses = Math.max(1, Math.min(500, Number(body.maxUses ?? 50)));
      const { data: invitation, error } = await supabase
        .from("school_invitations")
        .insert({
          school_id: user.schoolId,
          code,
          role: "student",
          class_id: classId,
          max_uses: maxUses,
          is_active: true,
          created_by: user.id,
        })
        .select("*")
        .single();

      if (error || !invitation) {
        return NextResponse.json(
          { error: error?.message ?? "Không thể tạo lời mời" },
          { status: 400 }
        );
      }
      return NextResponse.json({ invitation }, { status: 201 });
    }

    if (action === "add_by_email") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const rollNumber = body.rollNumber ? String(body.rollNumber).trim() : null;
      if (!email) {
        return NextResponse.json({ error: "Vui lòng nhập email" }, { status: 400 });
      }

      const admin = createSupabaseAdminClient();
      const { data: studentProfile } = await admin
        .from("profiles")
        .select("id, full_name, email, school_id")
        .eq("school_id", user.schoolId)
        .ilike("email", email)
        .maybeSingle();

      if (!studentProfile) {
        return NextResponse.json(
          { error: "Không tìm thấy học sinh nào thuộc trường của bạn với email này." },
          { status: 404 }
        );
      }

      const { data: studentRole } = await admin
        .from("user_roles")
        .select("id")
        .eq("user_id", studentProfile.id)
        .eq("school_id", user.schoolId)
        .eq("role", "student")
        .eq("is_active", true)
        .maybeSingle();

      if (!studentRole) {
        return NextResponse.json(
          { error: "Người dùng này chưa có vai trò học sinh đang hoạt động trong trường của bạn." },
          { status: 400 }
        );
      }

      const { data: member, error } = await supabase
        .from("class_members")
        .upsert(
          {
            school_id: user.schoolId,
            class_id: classId,
            student_id: studentProfile.id,
            roll_number: rollNumber,
            status: "active",
          },
          { onConflict: "class_id,student_id" }
        )
        .select("*")
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({ member }, { status: 201 });
    }

    if (action === "bulk_import") {
      const entries = Array.isArray(body.students)
        ? (body.students as Array<{ email?: string; studentCode?: string; rollNumber?: string }>)
        : [];
      if (entries.length === 0) {
        return NextResponse.json({ error: "Chưa có dữ liệu học sinh nào" }, { status: 400 });
      }

      const admin = createSupabaseAdminClient();
      const { data: schoolStudents } = await admin
        .from("profiles")
        .select("id, email, student_code")
        .eq("school_id", user.schoolId);

      const { data: activeStudentRoles } = await admin
        .from("user_roles")
        .select("user_id")
        .eq("school_id", user.schoolId)
        .eq("role", "student")
        .eq("is_active", true);

      const validStudentIds = new Set((activeStudentRoles ?? []).map((r) => r.user_id));
      const byEmail = new Map<string, string>();
      const byCode = new Map<string, string>();
      for (const s of schoolStudents ?? []) {
        if (!validStudentIds.has(s.id)) continue;
        byEmail.set(s.email.toLowerCase(), s.id);
        if (s.student_code) byCode.set(s.student_code.toUpperCase(), s.id);
      }

      let added = 0;
      const unmatched: string[] = [];

      for (const entry of entries) {
        const emailKey = entry.email?.trim().toLowerCase() ?? "";
        const codeKey = entry.studentCode?.trim().toUpperCase() ?? "";
        const studentId = (emailKey && byEmail.get(emailKey)) || (codeKey && byCode.get(codeKey));

        if (!studentId) {
          unmatched.push(entry.email || entry.studentCode || "Dòng không xác định");
          continue;
        }

        const { error: upsertErr } = await supabase.from("class_members").upsert(
          {
            school_id: user.schoolId,
            class_id: classId,
            student_id: studentId,
            roll_number: entry.rollNumber?.trim() || null,
            status: "active",
          },
          { onConflict: "class_id,student_id" }
        );
        if (!upsertErr) added += 1;
      }

      return NextResponse.json({ added, unmatched });
    }

    if (action === "transfer_class") {
      const studentId = String(body.studentId ?? "");
      const targetClassId = String(body.targetClassId ?? "");
      if (!studentId || !targetClassId) {
        return NextResponse.json(
          { error: "Vui lòng chọn học sinh và lớp chuyển đến" },
          { status: 400 }
        );
      }

      if (!(await canAccessClass(user, targetClassId))) {
        return NextResponse.json(
          { error: "Bạn không có quyền truy cập lớp chuyển đến" },
          { status: 403 }
        );
      }

      await supabase
        .from("class_members")
        .update({ status: "transferred" })
        .eq("class_id", classId)
        .eq("student_id", studentId)
        .eq("school_id", user.schoolId);

      const { error: targetErr } = await supabase.from("class_members").upsert(
        {
          school_id: user.schoolId,
          class_id: targetClassId,
          student_id: studentId,
          status: "active",
        },
        { onConflict: "class_id,student_id" }
      );

      if (targetErr) {
        return NextResponse.json({ error: targetErr.message }, { status: 400 });
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Thao tác không hợp lệ" }, { status: 400 });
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
    const supabase = await createSupabaseServerClient();

    if (typeof body.allowSelfJoin === "boolean") {
      const { error } = await supabase
        .from("classes")
        .update({ allow_self_join: body.allowSelfJoin })
        .eq("id", classId)
        .eq("school_id", user.schoolId);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }

    return NextResponse.json({ success: true });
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
    const memberId = searchParams.get("memberId");
    if (!memberId) {
      return NextResponse.json({ error: "Thiếu mã thành viên" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("class_members")
      .delete()
      .eq("id", memberId)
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
