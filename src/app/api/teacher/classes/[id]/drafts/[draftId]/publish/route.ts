import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { resolveClassByParam } from "@/lib/classes/context";
import {
  assertTeacherClassPermission,
  publishDraftToAssignment,
} from "@/lib/classes/draft-persistence";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; draftId: string }> }
) {
  try {
    const { id: classParam, draftId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }
    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const authCheck = await assertTeacherClassPermission(user, cls.id);
    if (!authCheck.ok) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: "draft" | "publish" | "schedule";
      scheduledPublishAt?: string | null;
    };

    const action = body.action ?? "publish";
    if (action !== "draft" && action !== "publish" && action !== "schedule") {
      return NextResponse.json({ error: "Hành động xuất bản không hợp lệ." }, { status: 400 });
    }

    const res = await publishDraftToAssignment({
      user,
      classId: cls.id,
      draftId,
      action,
      scheduledPublishAt: body.scheduledPublishAt ?? null,
    });

    if ("error" in res) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ assignmentId: res.assignmentId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
