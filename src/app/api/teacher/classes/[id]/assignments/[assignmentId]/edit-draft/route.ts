import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { ensureEditableDraftForAssignment } from "@/lib/classes/edit-draft-helper";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam, assignmentId } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);

  const result = await ensureEditableDraftForAssignment({
    user,
    classId: meta.id,
    classCode: meta.code,
    assignmentId,
  });

  if (!result) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập hoặc không thể tạo bản nháp chỉnh sửa" },
      { status: 404 }
    );
  }

  return NextResponse.json(result);
}
