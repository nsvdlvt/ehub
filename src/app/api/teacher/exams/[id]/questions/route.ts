import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canManageExam, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { questionInputSchema } from "@/lib/validations/schemas";

const saveQuestionsPayloadSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(3000).optional(),
  defaultDurationMinutes: z.coerce.number().int().min(1).max(480),
  status: z.enum(["draft", "published", "archived"]),
  questions: z.array(questionInputSchema).min(1, "Vui lòng thêm ít nhất một câu hỏi"),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    if (!(await canManageExam(user, id))) {
      return NextResponse.json({ error: "Không có quyền truy cập đề thi" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = saveQuestionsPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu câu hỏi đề thi không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: exam } = await supabase
      .from("exams")
      .select("id, current_version_id")
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .single();

    if (!exam) {
      return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    }

    let versionId = exam.current_version_id;
    let versionNumber = 1;
    let needsNewVersion = false;

    if (versionId) {
      const { data: currentVer } = await supabase
        .from("exam_versions")
        .select("id, version_number, is_locked")
        .eq("id", versionId)
        .single();
      if (currentVer) {
        versionNumber = currentVer.version_number;
        needsNewVersion = Boolean(currentVer.is_locked);
      }
    } else {
      needsNewVersion = true;
    }

    const totalPoints = parsed.data.questions.reduce(
      (sum, q) => sum + Number(q.points || 0),
      0
    );

    if (needsNewVersion) {
      const nextNum = versionId ? versionNumber + 1 : 1;
      const { data: newVer, error: verErr } = await supabase
        .from("exam_versions")
        .insert({
          school_id: user.schoolId,
          exam_id: exam.id,
          version_number: nextNum,
          title: parsed.data.title,
          instructions: parsed.data.instructions || null,
          total_points: totalPoints,
          is_locked: false,
          created_by: user.id,
        })
        .select("id, version_number")
        .single();

      if (verErr || !newVer) {
        return NextResponse.json(
          { error: verErr?.message ?? "Không thể tạo phiên bản đề thi" },
          { status: 400 }
        );
      }
      versionId = newVer.id;
      versionNumber = newVer.version_number;
    } else if (versionId) {
      // Delete existing questions in this unlocked version before inserting updated ordered list
      await supabase
        .from("questions")
        .delete()
        .eq("exam_version_id", versionId)
        .eq("school_id", user.schoolId);

      await supabase
        .from("exam_versions")
        .update({
          title: parsed.data.title,
          instructions: parsed.data.instructions || null,
          total_points: totalPoints,
        })
        .eq("id", versionId);
    }

    for (let idx = 0; idx < parsed.data.questions.length; idx += 1) {
      const q = parsed.data.questions[idx];
      const { data: insertedQ, error: qErr } = await supabase
        .from("questions")
        .insert({
          school_id: user.schoolId,
          exam_id: exam.id,
          exam_version_id: versionId!,
          question_type: q.question_type,
          order_index: idx,
          prompt_json: q.prompt_json,
          prompt_text: q.prompt_text,
          answer_key: q.answer_key ?? {},
          explanation_json: q.explanation_json ?? null,
          points: q.points,
          difficulty: q.difficulty,
          tags: q.tags ?? [],
          metadata: q.metadata ?? {},
        })
        .select("id")
        .single();

      if (qErr || !insertedQ) {
        return NextResponse.json(
          { error: qErr?.message ?? `Không thể lưu câu hỏi #${idx + 1}` },
          { status: 400 }
        );
      }

      if (q.options && q.options.length > 0) {
        const { error: optErr } = await supabase.from("question_options").insert(
          q.options.map((opt, optIdx) => ({
            school_id: user.schoolId!,
            question_id: insertedQ.id,
            label: opt.label,
            content_json: opt.content_json,
            content_text: opt.content_text,
            match_target: opt.match_target ?? null,
            is_correct: opt.is_correct,
            order_index: optIdx,
          }))
        );
        if (optErr) {
          return NextResponse.json({ error: optErr.message }, { status: 400 });
        }
      }

      const mediaItems = Array.isArray(q.metadata?.media_items)
        ? (q.metadata.media_items as Array<{
            media_type?: "image" | "audio" | "attachment";
            storage_bucket?: string;
            storage_path?: string;
            file_name?: string;
            mime_type?: string;
            size_bytes?: number;
          }>)
        : [];

      if (mediaItems.length > 0) {
        await supabase.from("question_media").insert(
          mediaItems
            .filter((m) => m.storage_path && m.file_name)
            .map((m, mIdx) => ({
              school_id: user.schoolId!,
              question_id: insertedQ.id,
              media_type: m.media_type ?? "image",
              storage_bucket: m.storage_bucket ?? "question-media",
              storage_path: m.storage_path!,
              file_name: m.file_name!,
              mime_type: m.mime_type ?? null,
              size_bytes: m.size_bytes ?? null,
              order_index: mIdx,
            }))
        );
      }
    }

    await supabase
      .from("exams")
      .update({
        title: parsed.data.title,
        description: parsed.data.description || null,
        instructions: parsed.data.instructions || null,
        default_duration_minutes: parsed.data.defaultDurationMinutes,
        status: parsed.data.status,
        total_points: totalPoints,
        current_version_id: versionId,
      })
      .eq("id", exam.id);

    await supabase.from("audit_logs").insert({
      school_id: user.schoolId,
      actor_id: user.id,
      action: "exam.questions_saved",
      entity_type: "exam",
      entity_id: exam.id,
      metadata: {
        versionNumber,
        questionCount: parsed.data.questions.length,
        totalPoints,
      },
    });

    return NextResponse.json({
      success: true,
      versionId,
      versionNumber,
      totalPoints,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
