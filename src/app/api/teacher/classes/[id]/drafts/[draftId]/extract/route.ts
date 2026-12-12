import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { resolveClassByParam } from "@/lib/classes/context";
import {
  assertTeacherClassPermission,
  loadDraftForClass,
  normalizeImportSettings,
  saveExtractionOutputToDraft,
} from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { EHubDocumentImportProvider } from "@/features/imports/ocr-provider";
import type { AssignmentDraftFileItem } from "@/types/database";

const MIME_TO_EXT: Record<string, "pdf" | "docx" | "doc" | "txt" | "png" | "jpg" | "jpeg"> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "image/png": "png",
  "image/jpeg": "jpg",
};

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; draftId: string }> }
) {
  try {
    const { id: classParam, draftId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId) {
      return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
    }
    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const authCheck = await assertTeacherClassPermission(user, cls.id);
    if (!authCheck.ok) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const existing = await loadDraftForClass(user, cls.id, draftId);
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy bản nháp." }, { status: 404 });
    }

    if (existing.status !== "draft" || existing.creationMode !== "interactive_import") {
      return NextResponse.json({ error: "Chỉ có thể tách đề trong bản nháp nhập câu hỏi." }, { status: 409 });
    }
    if (existing.questions.some((question) => question.extractionStatus === "confirmed")) {
      return NextResponse.json({
        error: "Bản nháp có câu hỏi đã xác nhận. Hãy tạo bản nháp mới để tách lại tài liệu.",
      }, { status: 409 });
    }

    const supabase = await createSupabaseServerClient();
    const contentType = request.headers.get("content-type") ?? "";
    let sourceFileItem: AssignmentDraftFileItem | null = existing.sourceFile;
    let buffer: Buffer | null = null;
    let resolvedExt: "pdf" | "docx" | "doc" | "txt" | "png" | "jpg" | "jpeg" = "docx";
    let importSettings = existing.importSettings;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      const settingsRaw = formData.get("importSettings") as string | null;
      if (settingsRaw) {
        try {
          importSettings = normalizeImportSettings(JSON.parse(settingsRaw));
        } catch {
          // keep previous settings
        }
      }
      if (file) {
        const ext = (MIME_TO_EXT[file.type] ??
          (file.name.split(".").pop() ?? "").toLowerCase()) as
          | "pdf"
          | "docx"
          | "doc"
          | "txt"
          | "png"
          | "jpg"
          | "jpeg";
        resolvedExt = ext;
        buffer = Buffer.from(await file.arrayBuffer());
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${user.schoolId}/${cls.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
        const mime =
          file.type ||
          Object.entries(MIME_TO_EXT).find(([, v]) => v === ext)?.[0] ||
          "application/octet-stream";

        const { error: uploadErr } = await supabase.storage
          .from("assignment-files")
          .upload(storagePath, buffer, { contentType: mime, upsert: false });

        if (uploadErr) {
          return NextResponse.json({ error: uploadErr.message }, { status: 400 });
        }

        const urlClient =
          process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
            ? createSupabaseAdminClient()
            : supabase;
        const { data: signed } = await urlClient.storage
          .from("assignment-files")
          .createSignedUrl(storagePath, 60 * 60 * 6);

        sourceFileItem = {
          id: crypto.randomUUID(),
          storageBucket: "assignment-files",
          storagePath,
          fileName: file.name,
          mimeType: mime,
          fileSize: file.size,
          signedUrl: signed?.signedUrl ?? null,
          fileRole: "import_source",
        };
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        importSettings?: Record<string, unknown>;
      };
      if (body.importSettings) {
        importSettings = normalizeImportSettings({
          ...existing.importSettings,
          ...body.importSettings,
        });
      }
    }

    if (!sourceFileItem) {
      return NextResponse.json(
        { error: "Bản nháp chưa có file nguồn để chạy phân tích lại." },
        { status: 400 }
      );
    }

    if (!buffer) {
      const dlClient =
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
          ? createSupabaseAdminClient()
          : supabase;
      const { data: blob, error: dlErr } = await dlClient.storage
        .from(sourceFileItem.storageBucket || "assignment-files")
        .download(sourceFileItem.storagePath);
      if (dlErr || !blob) {
        return NextResponse.json(
          { error: dlErr?.message ?? "Không thể tải file nguồn từ Storage." },
          { status: 400 }
        );
      }
      buffer = Buffer.from(await blob.arrayBuffer());
      const extFromName = (sourceFileItem.fileName.split(".").pop() ?? "").toLowerCase();
      resolvedExt = (MIME_TO_EXT[sourceFileItem.mimeType] ?? extFromName) as
        | "pdf"
        | "docx"
        | "doc"
        | "txt"
        | "png"
        | "jpg"
        | "jpeg";
    }

    let templateContext: {
      id: string;
      name: string;
      configuration: Record<string, unknown>;
    } | null = null;
    if (importSettings.extractionMethod === "template" && importSettings.templateId) {
      const { data: tpl } = await supabase
        .from("extraction_templates")
        .select("id, name, configuration")
        .eq("id", importSettings.templateId)
        .eq("owner_id", user.id)
        .maybeSingle();
      if (tpl) {
        templateContext = {
          id: tpl.id,
          name: tpl.name,
          configuration: (tpl.configuration ?? {}) as Record<string, unknown>,
        };
      }
    }

    const provider = new EHubDocumentImportProvider();
    const result = await provider.processStructured(
      buffer,
      resolvedExt,
      sourceFileItem.fileName,
      importSettings,
      templateContext
    );

    if (existing.questions.length > 0 && result.extraction.questions.length === 0) {
      return NextResponse.json({ error: result.notice }, { status: 422 });
    }

    const saved = await saveExtractionOutputToDraft({
      schoolId: user.schoolId,
      draftId,
      sourceFile: sourceFileItem,
      expectedUpdatedAt: existing.updatedAt,
      extraction: result.extraction,
      importSettings,
      notice: result.notice,
      providerName: result.providerName,
    });

    if ("error" in saved) {
      return NextResponse.json({ error: saved.error }, { status: 400 });
    }

    const hydrated = await loadDraftForClass(user, cls.id, draftId);
    return NextResponse.json({
      draft: hydrated,
      notice: result.notice,
      ocrSucceeded: result.ocrSucceeded,
      totalPages: result.totalPages ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
