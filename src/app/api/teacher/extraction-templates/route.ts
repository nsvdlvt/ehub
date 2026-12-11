import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEFAULT_IMPORT_SETTINGS,
  type ExtractionTemplateConfig,
} from "@/features/imports/document-types";
import { parseTxtToBlocks } from "@/features/imports/txt-structured-parser";
import { analyzeStructuredDocument } from "@/features/imports/structured-analyzer";

export async function GET() {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!user.roles.includes("teacher") && !user.roles.includes("school_admin"))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("extraction_templates")
      .select("id, name, description, configuration, created_at, updated_at")
      .eq("school_id", user.schoolId)
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const templates = (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      configuration: (row.configuration ?? {}) as ExtractionTemplateConfig,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));

    return NextResponse.json({ templates });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!user.roles.includes("teacher") && !user.roles.includes("school_admin"))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: "create" | "preview";
      name?: string;
      description?: string | null;
      configuration?: ExtractionTemplateConfig;
      sampleText?: string;
    };

    if (body.action === "preview") {
      const sampleText = (body.sampleText ?? "").trim();
      if (!sampleText) {
        return NextResponse.json(
          { error: "Vui lòng nhập hoặc dán nội dung mẫu để xem trước." },
          { status: 400 }
        );
      }
      const blocks = parseTxtToBlocks(Buffer.from(sampleText, "utf8"));
      const extraction = analyzeStructuredDocument(
        blocks,
        {
          ...DEFAULT_IMPORT_SETTINGS,
          extractionMethod: "template",
        },
        {
          id: "preview",
          name: body.name?.trim() || "Mẫu xem trước",
          configuration: body.configuration ?? {},
        }
      );
      return NextResponse.json({ preview: extraction });
    }

    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "Vui lòng nhập tên mẫu trích xuất." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("extraction_templates")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
        name,
        description: body.description?.trim() || null,
        configuration: body.configuration ?? {},
      })
      .select("id, name, description, configuration, created_at, updated_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Không thể lưu mẫu." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        template: {
          id: data.id,
          name: data.name,
          description: data.description,
          configuration: (data.configuration ?? {}) as ExtractionTemplateConfig,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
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
