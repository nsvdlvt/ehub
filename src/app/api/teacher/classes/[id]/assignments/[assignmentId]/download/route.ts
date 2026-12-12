import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const user = await getCurrentUserContext();
  if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  const { id: classParam, assignmentId } = await context.params;
  const { meta } = await loadTeacherClassMeta(user, classParam);
  const supabase = await createSupabaseServerClient();

  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, title, instructions, assignment_mode, exam_version_id, class_id, school_id")
    .eq("id", assignmentId)
    .eq("class_id", meta.id)
    .eq("school_id", user.schoolId)
    .maybeSingle();

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập" }, { status: 404 });
  }

  // Prefer original uploaded file when present (original document or import source)
  const { data: files } = await supabase
    .from("assignment_files")
    .select("file_role, file_name, storage_bucket, storage_path")
    .eq("assignment_id", assignmentId)
    .in("file_role", ["original_document", "import_source", "supporting_attachment"]);

  const preferredFile =
    files?.find((f) => f.file_role === "original_document") ??
    files?.find((f) => f.file_role === "import_source") ??
    files?.[0];

  if (preferredFile?.storage_path) {
    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    const storageClient = hasServiceKey ? createSupabaseAdminClient() : supabase;
    const { data: signed } = await storageClient.storage
      .from(preferredFile.storage_bucket || "assignment-files")
      .createSignedUrl(preferredFile.storage_path, 120, {
        download: preferredFile.file_name || true,
      });

    if (signed?.signedUrl) {
      return NextResponse.redirect(signed.signedUrl);
    }
  }

  // Structured export when assignment has questions in exam_version_id
  const [{ data: groups }, { data: questions }] = assignment.exam_version_id
    ? await Promise.all([
        supabase
          .from("reading_groups")
          .select("id, title, instructions, passage_text, order_index")
          .eq("exam_version_id", assignment.exam_version_id)
          .order("order_index"),
        supabase
          .from("questions")
          .select("id, order_index, question_type, prompt_text, reading_group_id, question_options(id, label, content_text, is_correct, order_index)")
          .eq("exam_version_id", assignment.exam_version_id)
          .order("order_index"),
      ])
    : [{ data: [] }, { data: [] }];

  const groupMap = new Map((groups ?? []).map((g) => [g.id, g]));
  let lastGroupId: string | null = null;
  const answerKeyRows: string[] = [];

  const bodyChunks: string[] = [
    `<h1>${escapeHtml(assignment.title)}</h1>`,
    assignment.instructions ? `<p><em>${escapeHtml(assignment.instructions)}</em></p>` : "",
  ];

  (questions ?? []).forEach((q, idx) => {
    if (q.reading_group_id && q.reading_group_id !== lastGroupId) {
      const grp = groupMap.get(q.reading_group_id);
      if (grp) {
        bodyChunks.push(
          `<div style="border-left:3px solid #2188db;padding:8px 12px;margin:14px 0;background:#f8fafc;">` +
            (grp.instructions ? `<p><strong>${escapeHtml(grp.instructions)}</strong></p>` : "") +
            (grp.title ? `<p><strong>${escapeHtml(grp.title)}</strong></p>` : "") +
            (grp.passage_text ? `<p>${escapeHtml(grp.passage_text).replace(/\n/g, "<br/>")}</p>` : "") +
            `</div>`
        );
      }
      lastGroupId = q.reading_group_id;
    }

    const opts = Array.isArray(q.question_options)
      ? [...q.question_options].sort((a, b) => a.order_index - b.order_index)
      : [];

    const letters = ["A", "B", "C", "D", "E", "F"];
    const correctLabels = opts
      .map((o, i) => (o.is_correct ? letters[i] ?? o.label ?? String(i + 1) : null))
      .filter(Boolean);
    answerKeyRows.push(`Câu ${idx + 1}: <strong>${escapeHtml(correctLabels.join(", ") || "—")}</strong>`);

    bodyChunks.push(`<p><strong>Câu ${idx + 1}:</strong> ${escapeHtml(q.prompt_text || "")}</p>`);
    opts.forEach((o, i) => {
      const letter = letters[i] ?? o.label ?? String(i + 1);
      bodyChunks.push(`<p style="margin-left:16px;"><strong>${escapeHtml(letter)}.</strong> ${escapeHtml(o.content_text || "")}</p>`);
    });
  });

  if (answerKeyRows.length > 0) {
    bodyChunks.push(`<hr/><h3>Bảng đáp án tham khảo</h3><p>${answerKeyRows.join(" &nbsp;|&nbsp; ")}</p>`);
  }

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(assignment.title)}</title></head><body style="font-family:Arial,sans-serif;line-height:1.5;max-width:800px;margin:24px auto;">${bodyChunks.join("\n")}</body></html>`;
  const safeFile = assignment.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60) || "de-bai";

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "application/msword; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFile}.doc"`,
    },
  });
}
