import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { resolveClassByParam } from "@/lib/classes/context";
import { assertTeacherClassPermission } from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: classParam } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }
    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const perm = await assertTeacherClassPermission(user, cls.id);
    if (!perm.ok) {
      return NextResponse.json({ error: perm.error }, { status: perm.status });
    }

    const supabase = await createSupabaseServerClient();
    const { data: groups } = await supabase
      .from("class_study_groups")
      .select("id, name, created_at, members:class_study_group_members(student_id)")
      .eq("class_id", cls.id)
      .eq("school_id", user.schoolId)
      .order("name", { ascending: true });

    const formatted = (groups ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      memberIds: Array.isArray(g.members)
        ? (g.members as Array<{ student_id: string }>).map((m) => m.student_id)
        : [],
    }));

    return NextResponse.json({ groups: formatted });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: classParam } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }
    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const perm = await assertTeacherClassPermission(user, cls.id);
    if (!perm.ok) {
      return NextResponse.json({ error: perm.error }, { status: perm.status });
    }

    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      studentIds?: string[];
    };
    const name = body.name?.trim() ?? "";
    if (!name) {
      return NextResponse.json({ error: "Vui lòng nhập tên nhóm học tập." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: created, error: createErr } = await supabase
      .from("class_study_groups")
      .insert({
        school_id: user.schoolId,
        class_id: cls.id,
        name,
        created_by: user.id,
      })
      .select("id, name")
      .single();

    if (createErr || !created) {
      return NextResponse.json(
        { error: createErr?.message ?? "Không thể tạo nhóm học tập" },
        { status: 400 }
      );
    }

    const studentIds = Array.isArray(body.studentIds) ? body.studentIds : [];
    if (studentIds.length > 0) {
      const { data: validMembers } = await supabase
        .from("class_members")
        .select("student_id")
        .eq("class_id", cls.id)
        .eq("status", "active")
        .in("student_id", studentIds);

      const allowedIds = (validMembers ?? []).map((m) => m.student_id);
      if (allowedIds.length > 0) {
        await supabase.from("class_study_group_members").insert(
          allowedIds.map((sid) => ({
            group_id: created.id,
            student_id: sid,
          }))
        );
      }
    }

    return NextResponse.json(
      { group: { id: created.id, name: created.name, memberIds: studentIds } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
