import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const requestSchema = z.object({
  schoolCode: z.string().trim().min(3),
  role: z.enum(["teacher", "student"]),
  email: z.string().email().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { valid: false, message: "Định dạng mã trường hoặc vai trò không hợp lệ." },
        { status: 400 }
      );
    }

    const code = parsed.data.schoolCode.toUpperCase();
    const role = parsed.data.role;
    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    if (!hasServiceKey) {
      // Enrollment RPC verifies school/invitation code server-side on signup submission
      return NextResponse.json({ valid: true, deferred: true });
    }
    const admin = createSupabaseAdminClient();

    // Check individual invitation code first
    const { data: invitation } = await admin
      .from("school_invitations")
      .select("id, role, email, max_uses, uses_count, expires_at, is_active")
      .ilike("code", code)
      .eq("is_active", true)
      .maybeSingle();

    if (invitation) {
      if (invitation.role !== role) {
        return NextResponse.json(
          { valid: false, message: "Mã mời không khớp với vai trò đã chọn." },
          { status: 400 }
        );
      }
      if (invitation.expires_at && new Date(invitation.expires_at) <= new Date()) {
        return NextResponse.json(
          { valid: false, message: "Mã mời này đã hết hạn." },
          { status: 400 }
        );
      }
      if (invitation.uses_count >= invitation.max_uses) {
        return NextResponse.json(
          { valid: false, message: "Mã mời này đã đạt giới hạn lượt sử dụng." },
          { status: 400 }
        );
      }
      if (
        invitation.email &&
        parsed.data.email &&
        invitation.email.toLowerCase() !== parsed.data.email.toLowerCase()
      ) {
        return NextResponse.json(
          { valid: false, message: "Mã mời được cấp cho một địa chỉ email khác." },
          { status: 400 }
        );
      }
      return NextResponse.json({ valid: true });
    }

    // Fall back to school join code
    const column = role === "teacher" ? "teacher_join_code" : "student_join_code";
    const { data: school } = await admin
      .from("schools")
      .select("id")
      .ilike(column, code)
      .eq("is_active", true)
      .maybeSingle();

    if (!school) {
      return NextResponse.json(
        {
          valid: false,
          message: "Không tìm thấy mã trường hoặc mã mời đang hoạt động khớp với lựa chọn của bạn.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ valid: true });
  } catch (err) {
    return NextResponse.json(
      {
        valid: false,
        message: err instanceof Error ? err.message : "Dịch vụ xác thực hiện không khả dụng.",
      },
      { status: 500 }
    );
  }
}
