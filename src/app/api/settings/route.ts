import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function PATCH(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }

    const body = await request.json();
    const supabase = await createSupabaseServerClient();

    const updates: Record<string, unknown> = {};
    if (typeof body.fullName === "string" && body.fullName.trim().length >= 2) {
      updates.full_name = body.fullName.trim();
    }
    if (typeof body.phone === "string") {
      updates.phone = body.phone.trim() || null;
    }
    if (typeof body.bio === "string") {
      updates.bio = body.bio.trim() || null;
    }
    if (typeof body.teacherCode === "string") {
      updates.teacher_code = body.teacherCode.trim() || null;
    }
    if (typeof body.studentCode === "string") {
      updates.student_code = body.studentCode.trim() || null;
    }
    if (typeof body.avatarUrl === "string" || body.avatarUrl === null) {
      updates.avatar_url = body.avatarUrl;
    }
    if (body.preferences && typeof body.preferences === "object") {
      const currentPrefs = (user.profile?.preferences ?? {}) as Record<string, unknown>;
      updates.preferences = {
        ...currentPrefs,
        ...body.preferences,
      };
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "Không có cài đặt hợp lệ nào được cung cấp" }, { status: 400 });
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
