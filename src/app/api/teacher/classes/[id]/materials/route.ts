import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

    const contentType = request.headers.get("content-type") ?? "";
    const supabase = await createSupabaseServerClient();

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      const title = String(formData.get("title") ?? "").trim();
      const description = String(formData.get("description") ?? "").trim();
      const category = String(formData.get("category") ?? "") === "lesson" ? "lesson" : "material";

      if (!file || !title) {
        return NextResponse.json(
          { error: "Vui lòng nhập tiêu đề và chọn tệp" },
          { status: 400 }
        );
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${user.schoolId}/${classId}/${Date.now()}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const { error: uploadErr } = await supabase.storage
        .from("class-materials")
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json({ error: uploadErr.message }, { status: 400 });
      }

      const { data: material, error: dbErr } = await supabase
        .from("class_materials")
        .insert({
          school_id: user.schoolId,
          class_id: classId,
          uploaded_by: user.id,
          title,
          description: description || null,
          category,
          material_type: "file",
          storage_bucket: "class-materials",
          storage_path: storagePath,
          file_name: file.name,
          mime_type: file.type || null,
          size_bytes: file.size,
        })
        .select("*")
        .single();

      if (dbErr) {
        return NextResponse.json({ error: dbErr.message }, { status: 400 });
      }
      return NextResponse.json({ material }, { status: 201 });
    }

    const body = await request.json();
    const title = String(body.title ?? "").trim();
    const externalUrl = String(body.externalUrl ?? "").trim();
    const description = String(body.description ?? "").trim();
    const category = body.category === "lesson" ? "lesson" : "material";

    if (!title || !externalUrl) {
      return NextResponse.json(
        { error: "Vui lòng nhập tiêu đề và đường dẫn URL" },
        { status: 400 }
      );
    }

    const { data: material, error } = await supabase
      .from("class_materials")
      .insert({
        school_id: user.schoolId,
        class_id: classId,
        uploaded_by: user.id,
        title,
        description: description || null,
        category,
        material_type: "link",
        external_url: externalUrl,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ material }, { status: 201 });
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
    const materialId = searchParams.get("materialId");
    if (!materialId) {
      return NextResponse.json({ error: "Thiếu mã tài liệu" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("class_materials")
      .delete()
      .eq("id", materialId)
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
