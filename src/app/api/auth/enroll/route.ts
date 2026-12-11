import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu ghi danh không hợp lệ" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc("complete_user_enrollment", {
      p_full_name: parsed.data.fullName,
      p_school_code: parsed.data.schoolCode?.trim() || null,
      p_role: parsed.data.role,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      enrollment: data,
      redirectTo: parsed.data.role === "teacher" ? "/teacher" : "/student",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ghi danh thất bại" },
      { status: 500 }
    );
  }
}
