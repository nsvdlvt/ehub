import { createClient } from "@supabase/supabase-js";
import { requireSupabasePublicEnv } from "./env";

/**
 * Server-only admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Never import this module into Client Components or expose it to the browser.
 */
export function createSupabaseAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error("Không được gọi createSupabaseAdminClient trên trình duyệt.");
  }

  const { url } = requireSupabasePublicEnv();
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!serviceRoleKey) {
    throw new Error(
      "Thiếu SUPABASE_SERVICE_ROLE_KEY (hoặc SUPABASE_SECRET_KEY). Vui lòng cấu hình trong biến môi trường máy chủ (.env.local)."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
