import { cache } from "react";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import type { AppRole, AuthenticatedUserContext, Profile, School } from "@/types/database";

export const getCurrentUserContext = cache(
  async (): Promise<AuthenticatedUserContext | null> => {
    await connection();
    const { isConfigured } = getSupabasePublicEnv();
    if (!isConfigured) {
      return null;
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const [{ data: profile }, { data: roleRows }] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle<Profile>(),
      supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("is_active", true),
    ]);

    let school: Pick<School, "id" | "name" | "slug" | "code" | "timezone"> | null = null;
    if (profile?.school_id) {
      const { data: schoolData } = await supabase
        .from("schools")
        .select("id, name, slug, code, timezone")
        .eq("id", profile.school_id)
        .maybeSingle();
      school = schoolData;
    }

    const roles = (roleRows ?? []).map((row) => row.role as AppRole);

    return {
      id: user.id,
      email: user.email ?? profile?.email ?? "",
      schoolId: profile?.school_id ?? null,
      school,
      profile: profile ?? null,
      roles,
      onboardingCompleted: Boolean(
        profile?.onboarding_completed && profile?.school_id && roles.length > 0
      ),
    };
  }
);
