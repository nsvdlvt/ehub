import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv } from "./env";
import type { AppRole } from "@/types/database";

const TEACHER_PREFIX = "/teacher";
const STUDENT_PREFIX = "/student";
const ONBOARDING_PATH = "/onboarding";
const AUTH_PATHS = ["/login", "/register", "/forgot-password", "/reset-password"];

export async function updateSessionAndGuardRoutes(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { url, anonKey, isConfigured } = getSupabasePublicEnv();

  if (!isConfigured) {
    return supabaseResponse;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const pathname = request.nextUrl.pathname;
  const isTeacherRoute = pathname.startsWith(TEACHER_PREFIX);
  const isStudentRoute = pathname.startsWith(STUDENT_PREFIX);
  const isOnboardingRoute = pathname.startsWith(ONBOARDING_PATH);
  const isProfileRoute = pathname.startsWith("/profile");
  const isNotificationsRoute = pathname.startsWith("/notifications");
  const isProtectedRoute =
    isTeacherRoute || isStudentRoute || isOnboardingRoute || isProfileRoute || isNotificationsRoute;
  const isAuthPage = AUTH_PATHS.some((p) => pathname.startsWith(p));

  // Skip auth/DB round-trips for public assets, landing, and API routes (APIs enforce their own auth)
  if (!isProtectedRoute && !isAuthPage) {
    return supabaseResponse;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user?.id;

  if (!userId && isProtectedRoute) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("redirectTo", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  if (!userId) {
    return supabaseResponse;
  }

  // Fetch profile & roles in parallel for authenticated user
  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase
      .from("profiles")
      .select("school_id, onboarding_completed")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("is_active", true),
  ]);

  const roles = (roleRows ?? []).map((r) => r.role as AppRole);
  const isOnboarded = Boolean(profile?.onboarding_completed && profile?.school_id && roles.length > 0);
  const isTeacher = roles.includes("teacher");
  const isStudent = roles.includes("student");

  if (!isOnboarded && (isTeacherRoute || isStudentRoute || isProfileRoute || isNotificationsRoute)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = ONBOARDING_PATH;
    return NextResponse.redirect(redirectUrl);
  }

  if (isOnboarded && isOnboardingRoute) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = isTeacher ? "/teacher" : "/student";
    return NextResponse.redirect(redirectUrl);
  }

  if (isOnboarded && (pathname === "/login" || pathname === "/register")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = isTeacher ? "/teacher" : "/student";
    return NextResponse.redirect(redirectUrl);
  }

  // Role-based route isolation (secondary check; primary check runs inside Server Components & APIs)
  if (isOnboarded && isTeacherRoute && !isTeacher) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = isStudent ? "/student" : ONBOARDING_PATH;
    return NextResponse.redirect(redirectUrl);
  }

  if (isOnboarded && isStudentRoute && !isStudent) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = isTeacher ? "/teacher" : ONBOARDING_PATH;
    return NextResponse.redirect(redirectUrl);
  }

  // Allow forgot-password/reset-password even when authenticated (recovery session)
  if (isAuthPage && pathname !== "/reset-password" && !isOnboarded) {
    return supabaseResponse;
  }

  return supabaseResponse;
}
