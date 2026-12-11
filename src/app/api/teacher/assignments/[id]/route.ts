import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessAssignment, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    if (!(await canAccessAssignment(user, id))) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập bài thi này" }, { status: 403 });
    }

    const body = await request.json();
    const updates: Record<string, unknown> = {};

    if (
      typeof body.status === "string" &&
      ["draft", "published", "closed", "archived"].includes(body.status)
    ) {
      updates.status = body.status;
      if (body.status === "published") {
        updates.published_at = new Date().toISOString();
      }
    }

    if (typeof body.resultsReleased === "boolean") {
      updates.results_released = body.resultsReleased;
    }

    if (typeof body.allowResubmission === "boolean") {
      updates.allow_resubmission = body.allowResubmission;
      if (body.allowResubmission && typeof body.maxAttempts !== "number") {
        // Ensure max_attempts is at least 2 when enabling resubmission
        updates.max_attempts = 3;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "Không có trường hợp lệ để cập nhật" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: assignment, error } = await supabase
      .from("assignments")
      .update(updates)
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ assignment });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
