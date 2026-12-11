import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { LandingPageClient } from "@/components/landing/landing-page";

export default async function HomePage() {
  const user = await getCurrentUserContext();
  const isAuthenticated = Boolean(user?.onboardingCompleted);
  const dashboardHref = hasRole(user, "teacher")
    ? "/teacher"
    : hasRole(user, "student")
      ? "/student"
      : "/onboarding";

  return (
    <LandingPageClient
      isAuthenticated={isAuthenticated}
      dashboardHref={dashboardHref}
    />
  );
}
