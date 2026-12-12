import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { applyDraftToPublishedAssignment } from "@/lib/classes/apply-draft-helper";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam, assignmentId } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const body = (await req.json().catch(() => null)) as {
    draftId?: string;
    password?: string;
    config?: Record<string, unknown>;
  } | null;

  if (!body?.draftId) {
    return NextResponse.json({ error: "Thiếu mã bản nháp" }, { status: 400 });
  }

  const res = await applyDraftToPublishedAssignment({
    user,
    classId: meta.id,
    classCode: meta.code,
    assignmentId,
    draftId: body.draftId,
    password: body.password,
    configOverride: body.config,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  return NextResponse.json(res);
}
