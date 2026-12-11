import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { questionFolderSchema } from "@/lib/validations/schemas";

export async function GET() {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("question_folders")
      .select("*")
      .eq("school_id", user.schoolId)
      .eq("owner_id", user.id)
      .order("name");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ folders: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = questionFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu thư mục không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: folder, error } = await supabase
      .from("question_folders")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
        name: parsed.data.name,
        description: parsed.data.description || null,
        subject_id: parsed.data.subjectId || null,
        parent_id: parsed.data.parentId || null,
        color: parsed.data.color || "#4f46e5",
      })
      .select("*")
      .single();

    if (error || !folder) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể tạo thư mục" },
        { status: 400 }
      );
    }

    return NextResponse.json({ folder }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Thiếu mã thư mục" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("question_folders")
      .delete()
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .eq("owner_id", user.id);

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
