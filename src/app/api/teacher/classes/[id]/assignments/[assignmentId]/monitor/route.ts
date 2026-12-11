import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { resolveClassByParam } from "@/lib/classes/context";
import { assertTeacherClassPermission } from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  try {
    const { id: classParam, assignmentId } = await context.params;
    const { searchParams } = new URL(request.url);
    const attemptId = searchParams.get("attemptId");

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
    const { data: assign } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", assignmentId)
      .eq("class_id", cls.id)
      .eq("school_id", user.schoolId)
      .maybeSingle();

    if (!assign) {
      return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
    }

    let query = supabase
      .from("exam_monitoring_events")
      .select(
        "id, attempt_id, student_id, event_type, sequence_number, occurred_at, received_at, duration_ms, metadata"
      )
      .eq("assignment_id", assignmentId)
      .order("sequence_number", { ascending: true });

    if (attemptId) {
      query = query.eq("attempt_id", attemptId);
    } else {
      query = query.order("received_at", { ascending: false }).limit(150);
    }

    const { data: events, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ events: events ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  try {
    const { id: classParam, assignmentId } = await context.params;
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
      studentId?: string;
      attemptId?: string;
      note?: string;
    };

    const noteText = (body.note ?? "").trim();
    const supabase = await createSupabaseServerClient();

    if (body.attemptId) {
      const { error } = await supabase
        .from("exam_attempts")
        .update({ teacher_feedback: noteText || null })
        .eq("id", body.attemptId)
        .eq("assignment_id", assignmentId)
        .eq("school_id", user.schoolId);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (body.studentId) {
      await supabase
        .from("student_teacher_notes")
        .insert({
          school_id: user.schoolId,
          class_id: cls.id,
          student_id: body.studentId,
          teacher_id: user.id,
          note: noteText,
          is_shared_with_student: false,
        });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
