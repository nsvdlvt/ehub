import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { resolveClassByParam } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || !hasRole(user, "student")) {
    return NextResponse.json({ error: "Không có quyền thực hiện" }, { status: 403 });
  }

  const { id: classParam } = await params;
  const cls = await resolveClassByParam(classParam, user.schoolId);
  if (!cls) {
    return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: result, error: rpcError } = await supabase.rpc(
    "student_leave_class",
    { p_class_id: cls.id }
  );

  if (rpcError) {
    return NextResponse.json({ error: "Không thể rời khỏi lớp học" }, { status: 500 });
  }

  const parsed = (result ?? {}) as { ok?: boolean; error?: string };
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error ?? "Bạn không còn là thành viên hoạt động của lớp này" },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, classId: cls.id });
}
