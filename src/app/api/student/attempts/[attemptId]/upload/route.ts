import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: attempt } = await supabase
      .from("exam_attempts")
      .select("id, status")
      .eq("id", attemptId)
      .eq("student_id", user.id)
      .eq("school_id", user.schoolId)
      .single();

    if (!attempt || attempt.status !== "in_progress") {
      return NextResponse.json(
        { error: "Không tìm thấy lượt làm bài đang diễn ra" },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Chưa chọn tệp để tải lên" }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${user.schoolId}/${user.id}/${attemptId}/${Date.now()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from("student-submissions")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    return NextResponse.json({
      file_path: storagePath,
      file_name: file.name,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Tải tệp lên thất bại" },
      { status: 500 }
    );
  }
}
