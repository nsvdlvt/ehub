import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { resolveClassByParam } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { EHubDocumentImportProvider } from "@/features/imports/ocr-provider";

const MIME_TO_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
};

const PARSABLE_EXTS = new Set(["pdf", "docx", "doc", "png", "jpg", "jpeg"]);
const ALLOWED_EXTS = new Set([
  "pdf",
  "doc",
  "docx",
  "ppt",
  "pptx",
  "xls",
  "xlsx",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "webm",
]);

const MAX_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: classParam } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const cls = await resolveClassByParam(user.schoolId, classParam);
    if (!cls || !(await canAccessClass(user, cls.id))) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này" }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const parseQuestions = formData.get("parseQuestions") === "true";

    if (!file) {
      return NextResponse.json({ error: "Vui lòng chọn tệp để tải lên" }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Dung lượng tệp vượt quá giới hạn tối đa 50MB." },
        { status: 400 }
      );
    }

    // Validate MIME first, fallback safely to extension when browser sends generic octet-stream
    const mappedByMime = MIME_TO_EXT[file.type];
    const extByName = (file.name.split(".").pop() ?? "").toLowerCase();
    if (file.type && file.type !== "application/octet-stream" && !mappedByMime) {
      return NextResponse.json(
        { error: `Loại MIME không hợp lệ (${file.type}). Chỉ hỗ trợ PDF, Word, PowerPoint, Excel và ảnh.` },
        { status: 400 }
      );
    }

    const resolvedExt = mappedByMime ?? extByName;
    if (!ALLOWED_EXTS.has(resolvedExt)) {
      return NextResponse.json(
        { error: "Định dạng tệp không được hỗ trợ." },
        { status: 400 }
      );
    }

    const resolvedMime =
      mappedByMime
        ? file.type
        : Object.entries(MIME_TO_EXT).find(([, v]) => v === resolvedExt)?.[0] ??
          "application/octet-stream";

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${user.schoolId}/${cls.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const supabase = await createSupabaseServerClient();
    const { error: uploadErr } = await supabase.storage
      .from("assignment-files")
      .upload(storagePath, buffer, {
        contentType: resolvedMime,
        upsert: false,
      });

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

    let parsedResult = null;
    if (parseQuestions && PARSABLE_EXTS.has(resolvedExt)) {
      const provider = new EHubDocumentImportProvider();
      parsedResult = await provider.process(
        buffer,
        resolvedExt as "pdf" | "docx" | "doc" | "png" | "jpg" | "jpeg",
        file.name
      );
    }

    return NextResponse.json({
      file: {
        storageBucket: "assignment-files",
        storagePath,
        fileName: file.name,
        mimeType: resolvedMime,
        fileSize: file.size,
        signedUrl: signed?.signedUrl ?? null,
      },
      parsed: parsedResult,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Tải tệp lên thất bại" },
      { status: 500 }
    );
  }
}
