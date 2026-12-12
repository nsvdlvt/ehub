import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const commitSchema = z.object({
  examTitle: z.string().trim().min(2).max(200),
  subjectId: z.string().uuid().nullable().optional(),
  durationMinutes: z.coerce.number().int().min(1).max(480).default(45),
  questions: z
    .array(
      z.object({
        question_type: z.string(),
        prompt_text: z.string().trim().min(1),
        points: z.coerce.number().min(0).default(1),
        options: z
          .array(
            z.object({
              label: z.string(),
              content_text: z.string(),
              is_correct: z.boolean().default(false),
            })
          )
          .default([]),
        explanation_json: z.record(z.string(), z.unknown()).nullable().optional(),
        answer_key: z.record(z.string(), z.unknown()).optional(),
      })
    )
    .min(1),
});

function makeDoc(text = "") {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = commitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu xác nhận nhập đề không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: imp } = await supabase
      .from("exam_imports")
      .select("id")
      .eq("id", id)
      .eq("school_id", user.schoolId)
      .eq("uploaded_by", user.id)
      .single();

    if (!imp) {
      return NextResponse.json({ error: "Không tìm thấy bản ghi nhập đề" }, { status: 404 });
    }

    const totalPoints = parsed.data.questions.reduce(
      (sum, q) => sum + Number(q.points || 0),
      0
    );

    const { data: exam, error: examErr } = await supabase
      .from("exams")
      .insert({
        school_id: user.schoolId,
        owner_id: user.id,
        title: parsed.data.examTitle,
        subject_id: parsed.data.subjectId ?? null,
        default_duration_minutes: parsed.data.durationMinutes,
        total_points: totalPoints,
        status: "draft",
      })
      .select("*")
      .single();

    if (examErr || !exam) {
      return NextResponse.json(
        { error: examErr?.message ?? "Không thể tạo đề thi nháp" },
        { status: 400 }
      );
    }

    const { data: version } = await supabase
      .from("exam_versions")
      .insert({
        school_id: user.schoolId,
        exam_id: exam.id,
        version_number: 1,
        title: exam.title,
        total_points: totalPoints,
        is_locked: false,
        created_by: user.id,
      })
      .select("id")
      .single();

    if (!version) {
      return NextResponse.json({ error: "Không thể khởi tạo phiên bản đề thi" }, { status: 400 });
    }

    for (let idx = 0; idx < parsed.data.questions.length; idx += 1) {
      const q = parsed.data.questions[idx];
      const { data: insertedQ } = await supabase
        .from("questions")
        .insert({
          school_id: user.schoolId,
          exam_id: exam.id,
          exam_version_id: version.id,
          question_type: q.question_type,
          order_index: idx,
          prompt_json: makeDoc(q.prompt_text),
          prompt_text: q.prompt_text,
          explanation_json: q.explanation_json ?? null,
          answer_key: q.answer_key ?? {},
          points: q.points,
          difficulty: "medium",
          tags: ["imported"],
        })
        .select("id")
        .single();

      if (insertedQ && q.options.length > 0) {
        await supabase.from("question_options").insert(
          q.options.map((opt, optIdx) => ({
            school_id: user.schoolId!,
            question_id: insertedQ.id,
            label: opt.label,
            content_json: makeDoc(opt.content_text),
            content_text: opt.content_text,
            is_correct: opt.is_correct,
            order_index: optIdx,
          }))
        );
      }
    }

    await supabase
      .from("exams")
      .update({ current_version_id: version.id })
      .eq("id", exam.id);

    await supabase
      .from("exam_imports")
      .update({
        status: "completed",
        target_exam_id: exam.id,
        parsed_questions: parsed.data.questions,
      })
      .eq("id", imp.id);

    return NextResponse.json({ examId: exam.id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
