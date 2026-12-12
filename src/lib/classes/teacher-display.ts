import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClassTeacherDisplay } from "@/components/shared/class-teacher-context";

/**
 * Resolves homeroom/primary teacher name & avatar URL safely for both teachers and active students
 * via the RLS-scoped SECURITY DEFINER RPC `get_class_members_directory`.
 */
export const loadClassTeacherDisplay = cache(async function loadClassTeacherDisplay(
  classId: string
): Promise<ClassTeacherDisplay> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_class_members_directory", {
      p_class_id: classId,
    });
    if (error || !data) {
      return { teacherName: null, teacherAvatarUrl: null };
    }
    const dir = data as {
      teachers?: Array<{
        full_name?: string | null;
        avatar_url?: string | null;
        is_homeroom?: boolean;
      }>;
    };
    const teachers = Array.isArray(dir.teachers) ? dir.teachers : [];
    const primary = teachers.find((t) => t.is_homeroom) ?? teachers[0];
    return {
      teacherName: primary?.full_name ?? null,
      teacherAvatarUrl: primary?.avatar_url ?? null,
    };
  } catch {
    return { teacherName: null, teacherAvatarUrl: null };
  }
});
