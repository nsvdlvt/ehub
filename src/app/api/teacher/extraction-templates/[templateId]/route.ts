import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ExtractionTemplateConfig } from "@/features/imports/document-types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  try {
    const { templateId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!user.roles.includes("teacher") && !user.roles.includes("school_admin"))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string | null;
      configuration?: ExtractionTemplateConfig;
    };

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.name === "string" && body.name.trim()) {
      updates.name = body.name.trim();
    }
    if (body.description !== undefined) {
      updates.description = body.description?.trim() || null;
    }
    if (body.configuration !== undefined) {
      updates.configuration = body.configuration;
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("extraction_templates")
      .update(updates)
      .eq("id", templateId)
      .eq("owner_id", user.id)
      .eq("school_id", user.schoolId)
      .select("id, name, description, configuration, created_at, updated_at")
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Không tìm thấy mẫu." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      template: {
        id: data.id,
        name: data.name,
        description: data.description,
        configuration: (data.configuration ?? {}) as ExtractionTemplateConfig,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  try {
    const { templateId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!user.roles.includes("teacher") && !user.roles.includes("school_admin"))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: source } = await supabase
      .from("extraction_templates")
      .select("name, description, configuration")
      .eq("id", templateId)
      .eq("owner_id", user.id)
      .eq("school_id", user.schoolId)
      .maybeSingle();

    if (!source) {
      return NextResponse.json({ error: "Không tìm thấy mẫu gốc." }, { status: 404 });
    }

    const { data: copy, error } = await supabase
      .from("extraction_templates")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
        name: `${source.name} (Bản sao)`,
        description: source.description,
        configuration: source.configuration,
      })
      .select("id, name, description, configuration, created_at, updated_at")
      .single();

    if (error || !copy) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể nhân bản mẫu." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        template: {
          id: copy.id,
          name: copy.name,
          description: copy.description,
          configuration: (copy.configuration ?? {}) as ExtractionTemplateConfig,
          createdAt: copy.created_at,
          updatedAt: copy.updated_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  try {
    const { templateId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!user.roles.includes("teacher") && !user.roles.includes("school_admin"))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("extraction_templates")
      .delete()
      .eq("id", templateId)
      .eq("owner_id", user.id)
      .eq("school_id", user.schoolId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
