import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "";

  if (!tokenHash || !type) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Liên kết xác nhận không hợp lệ.")}`
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    type,
    token_hash: tokenHash,
  });

  if (error || !data.user) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(
        error?.message ?? "Xác minh email thất bại hoặc đã hết hạn."
      )}`
    );
  }

  if (type === "recovery" || next === "/reset-password") {
    return NextResponse.redirect(`${origin}/reset-password`);
  }

  // Check if user already enrolled
  const { data: profile } = await supabase
    .from("profiles")
    .select("school_id, onboarding_completed, full_name")
    .eq("id", data.user.id)
    .maybeSingle();

  const meta = data.user.user_metadata ?? {};
  if (
    !profile?.onboarding_completed &&
    (meta.intended_role === "teacher" || meta.intended_role === "student")
  ) {
    await supabase.rpc("complete_user_enrollment", {
      p_full_name:
        (meta.full_name as string | undefined) || profile?.full_name || "Người dùng EHub",
      p_school_code: typeof meta.school_code === "string" ? meta.school_code : null,
      p_role: meta.intended_role,
    });
  }

  const { data: roleRows } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", data.user.id)
    .eq("is_active", true);

  const roles = (roleRows ?? []).map((r) => r.role as AppRole);

  if (roles.includes("teacher")) {
    return NextResponse.redirect(`${origin}/teacher`);
  }
  if (roles.includes("student")) {
    return NextResponse.redirect(`${origin}/student`);
  }

  return NextResponse.redirect(`${origin}/onboarding`);
}
