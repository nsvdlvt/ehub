import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";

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
};

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: attempt } = await supabase
      .from("exam_attempts")
      .select("id, assignment_id, status, expires_at")
      .eq("id", attemptId)
      .eq("student_id", user.id)
      .eq("school_id", user.schoolId)
      .single();

    if (!attempt || attempt.status !== "in_progress") {
      return NextResponse.json(
        { error: "Lượt làm bài không ở trạng thái đang thực hiện" },
        { status: 400 }
      );
    }

    const { data: assignment } = await supabase
      .from("assignments")
      .select(
        "id, is_timed, auto_submit_on_expire, allow_late_submission, max_files, max_file_size_mb, allowed_file_types"
      )
      .eq("id", attempt.assignment_id)
      .single();

    if (!assignment) {
      return NextResponse.json({ error: "Không tìm thấy bài tập" }, { status: 404 });
    }

    if (
      assignment.is_timed &&
      !assignment.allow_late_submission &&
      new Date(attempt.expires_at).getTime() <= Date.now()
    ) {
      if (assignment.auto_submit_on_expire) {
        await finalizeAndGradeAttempt({
          attemptId,
          schoolId: user.schoolId,
          submissionMode: "auto_submitted",
        });
      }
      return NextResponse.json(
        { expired: true, error: "Đã hết thời gian làm bài" },
        { status: 409 }
      );
    }

    const { count: existingCount } = await supabase
      .from("submission_files")
      .select("id", { count: "exact", head: true })
      .eq("attempt_id", attemptId)
      .eq("student_id", user.id);

    if ((existingCount ?? 0) >= Number(assignment.max_files || 1)) {
      return NextResponse.json(
        { error: `Chỉ được tải lên tối đa ${assignment.max_files} tệp cho bài tập này.` },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Chưa chọn tệp để tải lên" }, { status: 400 });
    }

    const maxBytes = Number(assignment.max_file_size_mb || 20) * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      return NextResponse.json(
        { error: `Dung lượng tệp phải từ 1 byte đến ${assignment.max_file_size_mb}MB.` },
        { status: 400 }
      );
    }

    const mappedExt = MIME_TO_EXT[file.type];
    const extByName = (file.name.split(".").pop() ?? "").toLowerCase();
    const ext = mappedExt ?? extByName;
    if (file.type && file.type !== "application/octet-stream" && !mappedExt) {
      return NextResponse.json(
        { error: `Định dạng MIME (${file.type}) không được phép.` },
        { status: 400 }
      );
    }

    const allowedSet = new Set((assignment.allowed_file_types ?? []).map((t: string) => t.toLowerCase()));
    if (allowedSet.size > 0 && !allowedSet.has(ext)) {
      return NextResponse.json(
        { error: `Chỉ chấp nhận các định dạng: ${Array.from(allowedSet).join(", ").toUpperCase()}` },
        { status: 400 }
      );
    }

    const resolvedMime =
      mappedExt
        ? file.type
        : Object.entries(MIME_TO_EXT).find(([, v]) => v === ext)?.[0] ??
          "application/octet-stream";

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${user.schoolId}/${user.id}/${attemptId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from("student-submissions")
      .upload(storagePath, buffer, {
        contentType: resolvedMime,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 400 });
    }

    const { data: insertedFile, error: dbErr } = await supabase
      .from("submission_files")
      .insert({
        school_id: user.schoolId,
        attempt_id: attemptId,
        assignment_id: attempt.assignment_id,
        student_id: user.id,
        storage_bucket: "student-submissions",
        storage_path: storagePath,
        file_name: file.name,
        mime_type: resolvedMime,
        file_size: file.size,
      })
      .select("*")
      .single();

    if (dbErr || !insertedFile) {
      return NextResponse.json(
        { error: dbErr?.message ?? "Không thể lưu thông tin tệp đã tải lên" },
        { status: 400 }
      );
    }

    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    const urlClient = hasServiceKey ? createSupabaseAdminClient() : supabase;
    const { data: signed } = await urlClient.storage
      .from("student-submissions")
      .createSignedUrl(storagePath, 60 * 60);

    return NextResponse.json({
      file: {
        ...insertedFile,
        signedUrl: signed?.signedUrl ?? null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Tải tệp bài làm thất bại" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get("fileId");
    if (!fileId) {
      return NextResponse.json({ error: "Thiếu fileId cần xóa" }, { status: 400 });
    }

    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: fileRow } = await supabase
      .from("submission_files")
      .select("id, storage_bucket, storage_path, attempt_id, student_id")
      .eq("id", fileId)
      .eq("attempt_id", attemptId)
      .eq("student_id", user.id)
      .maybeSingle();

    if (!fileRow) {
      return NextResponse.json({ error: "Không tìm thấy tệp" }, { status: 404 });
    }

    const { error: delErr } = await supabase
      .from("submission_files")
      .delete()
      .eq("id", fileId);

    if (delErr) {
      return NextResponse.json(
        { error: "Không thể xóa tệp sau khi đã nộp bài." },
        { status: 400 }
      );
    }

    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    const storageClient = hasServiceKey ? createSupabaseAdminClient() : supabase;
    await storageClient.storage.from(fileRow.storage_bucket).remove([fileRow.storage_path]);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Xóa tệp thất bại" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const studentNote =
      typeof body.studentNote === "string" ? body.studentNote.slice(0, 3000) : "";

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("exam_attempts")
      .update({
        student_note: studentNote,
        last_saved_at: new Date().toISOString(),
      })
      .eq("id", attemptId)
      .eq("student_id", user.id)
      .eq("status", "in_progress");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ saved: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lưu ghi chú thất bại" },
      { status: 500 }
    );
  }
}
