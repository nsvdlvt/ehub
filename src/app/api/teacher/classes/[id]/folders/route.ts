import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("class_assignment_folders")
    .select("id, name, sort_order, created_at")
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ folders: data ?? [] });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const body = (await req.json().catch(() => null)) as { name?: string } | null;
  const name = (body?.name ?? "").trim();
  if (!name || name.length > 80) {
    return NextResponse.json(
      { error: "Tên thư mục phải từ 1 đến 80 ký tự" },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("class_assignment_folders")
    .select("id, name")
    .eq("class_id", meta.id)
    .ilike("name", name)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: `Thư mục "${existing.name}" đã tồn tại` },
      { status: 409 }
    );
  }

  const { data: folder, error } = await supabase
    .from("class_assignment_folders")
    .insert({
      school_id: user.schoolId,
      class_id: meta.id,
      name,
      created_by: user.id,
    })
    .select("id, name, sort_order, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ folder }, { status: 201 });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const body = (await req.json().catch(() => null)) as {
    oldName?: string;
    newName?: string;
  } | null;
  const oldName = (body?.oldName ?? "").trim();
  const newName = (body?.newName ?? "").trim();
  if (!oldName || !newName || newName.length > 80) {
    return NextResponse.json(
      { error: "Tên thư mục mới phải từ 1 đến 80 ký tự" },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: conflict } = await supabase
    .from("class_assignment_folders")
    .select("id, name")
    .eq("class_id", meta.id)
    .ilike("name", newName)
    .maybeSingle();

  if (conflict && conflict.name.toLowerCase() !== oldName.toLowerCase()) {
    return NextResponse.json(
      { error: `Thư mục "${conflict.name}" đã tồn tại` },
      { status: 409 }
    );
  }

  const { data: existingFolder } = await supabase
    .from("class_assignment_folders")
    .select("id")
    .eq("class_id", meta.id)
    .eq("name", oldName)
    .maybeSingle();

  if (existingFolder) {
    const { error } = await supabase
      .from("class_assignment_folders")
      .update({ name: newName })
      .eq("id", existingFolder.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { error } = await supabase.from("class_assignment_folders").insert({
      school_id: user.schoolId,
      class_id: meta.id,
      name: newName,
      created_by: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await supabase
    .from("assignments")
    .update({ folder_name: newName })
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .eq("folder_name", oldName);

  return NextResponse.json({ ok: true, name: newName });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const { searchParams } = new URL(req.url);
  const name = (searchParams.get("name") ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "Thiếu tên thư mục" }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  await supabase
    .from("assignments")
    .update({ folder_name: null })
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .eq("folder_name", name);

  const { error } = await supabase
    .from("class_assignment_folders")
    .delete()
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .eq("name", name);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
