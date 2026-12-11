import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canManageExam, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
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

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const mediaType = (formData.get("mediaType") as string | null) ?? "image";

    if (!file) {
      return NextResponse.json({ error: "Chưa tải tệp phương tiện nào lên" }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${user.schoolId}/${id}/${Date.now()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const supabase = await createSupabaseServerClient();
    const { error: uploadErr } = await supabase.storage
      .from("question-media")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    const { data: signed } = await supabase.storage
      .from("question-media")
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json({
      media: {
        media_type: mediaType === "audio" ? "audio" : "image",
        storage_bucket: "question-media",
        storage_path: storagePath,
        file_name: file.name,
        mime_type: file.type,
        size_bytes: file.size,
        signed_url: signed?.signedUrl ?? null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Tải tệp lên thất bại" },
      { status: 500 }
    );
  }
}
