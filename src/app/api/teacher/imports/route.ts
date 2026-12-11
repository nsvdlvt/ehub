import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EHubDocumentImportProvider } from "@/features/imports/ocr-provider";

const ALLOWED_EXT = new Set(["pdf", "docx", "png", "jpg", "jpeg"]);

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Chưa tải tệp nào lên" }, { status: 400 });
    }

    const ext = (file.name.split(".").pop() ?? "").toLowerCase() as
      | "pdf"
      | "docx"
      | "png"
      | "jpg"
      | "jpeg";

    if (!ALLOWED_EXT.has(ext)) {
      return NextResponse.json(
        { error: "Định dạng không được hỗ trợ. Chỉ chấp nhận: PDF, DOCX, PNG, JPG, JPEG." },
        { status: 400 }
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${user.schoolId}/${user.id}/${Date.now()}-${safeName}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const supabase = await createSupabaseServerClient();

    // 1. Store original file in Supabase Storage
    const { error: uploadErr } = await supabase.storage
      .from("exam-imports")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    // 2. Run DocumentImportProvider
    const provider = new EHubDocumentImportProvider();
    const parsed = await provider.process(buffer, ext, file.name);

    // 3. Create exam_imports record
    const { data: importRow, error: dbErr } = await supabase
      .from("exam_imports")
      .insert({
        school_id: user.schoolId,
        uploaded_by: user.id,
        file_name: file.name,
        file_type: ext,
        mime_type: file.type || null,
        size_bytes: file.size,
        storage_bucket: "exam-imports",
        storage_path: storagePath,
        provider_name: parsed.providerName,
        status: "review_pending",
        parsed_questions: parsed.questions,
        raw_extracted_text: parsed.rawText || null,
      })
      .select("*")
      .single();

    if (dbErr || !importRow) {
      return NextResponse.json(
        { error: dbErr?.message ?? "Không thể lưu bản ghi nhập đề" },
        { status: 400 }
      );
    }

    await supabase.from("import_pages").insert({
      school_id: user.schoolId,
      import_id: importRow.id,
      page_number: 1,
      image_storage_path: ["png", "jpg", "jpeg"].includes(ext) ? storagePath : null,
      extracted_text: parsed.rawText || null,
      ocr_payload: {
        provider: parsed.providerName,
        ocr_succeeded: parsed.ocrSucceeded,
        notice: parsed.notice,
      },
    });

    const { data: signed } = await supabase.storage
      .from("exam-imports")
      .createSignedUrl(storagePath, 60 * 60);

    return NextResponse.json({
      importRecord: importRow,
      signedUrl: signed?.signedUrl ?? null,
      ocrSucceeded: parsed.ocrSucceeded,
      notice: parsed.notice,
      questions: parsed.questions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Xử lý nhập đề thất bại" },
      { status: 500 }
    );
  }
}
