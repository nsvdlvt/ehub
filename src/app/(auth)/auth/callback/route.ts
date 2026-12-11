import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "";
  const errorDesc =
    searchParams.get("error_description") ?? searchParams.get("error");

  if (errorDesc) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(errorDesc)}`
    );
  }

  if (!code) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Thiếu mã xác thực OAuth.")}`
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(
        error?.message ?? "Xác thực Google thất bại."
      )}`
    );
  }

  // Check existing profile and school enrollment
  const { data: profile } = await supabase
    .from("profiles")
    .select("school_id, onboarding_completed")
    .eq("id", data.user.id)
    .maybeSingle();

  const { data: roleRows } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", data.user.id)
    .eq("is_active", true);

  const roles = (roleRows ?? []).map((r) => r.role as AppRole);
  const isEnrolled = Boolean(
    profile?.onboarding_completed && profile?.school_id && roles.length > 0
  );

  // Google OAuth never grants teacher/student permissions automatically without school validation
  if (!isEnrolled) {
    return NextResponse.redirect(`${origin}/onboarding`);
  }

  const isTeacher = roles.includes("teacher");
  const isStudent = roles.includes("student");

  if (next.startsWith("/teacher") && isTeacher) {
    return NextResponse.redirect(`${origin}${next}`);
  }
  if (next.startsWith("/student") && isStudent) {
    return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}${isTeacher ? "/teacher" : "/student"}`);
}
