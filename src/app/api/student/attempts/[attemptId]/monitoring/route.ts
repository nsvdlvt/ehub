import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_EVENTS = new Set([
  "TAB_HIDDEN",
  "TAB_VISIBLE",
  "WINDOW_BLUR",
  "WINDOW_FOCUS",
  "FULLSCREEN_EXIT",
  "FULLSCREEN_ENTER",
  "RECONNECTED",
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      eventType?: string;
      occurredAt?: string;
      durationMs?: number | null;
      metadata?: Record<string, unknown>;
    };

    const eventType = body.eventType ?? "";
    if (!ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json({ error: "Loại sự kiện giám sát không hợp lệ." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("record_my_monitoring_event", {
      p_attempt_id: attemptId,
      p_event_type: eventType,
      p_occurred_at: body.occurredAt || new Date().toISOString(),
      p_duration_ms:
        typeof body.durationMs === "number" && body.durationMs >= 0
          ? Math.round(body.durationMs)
          : null,
      p_metadata: body.metadata ?? {},
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ result: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
