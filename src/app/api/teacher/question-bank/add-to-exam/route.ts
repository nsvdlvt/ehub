import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canManageExam, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const addToExamSchema = z.object({
  examId: z.string().uuid("Vui lòng chọn một đề thi hợp lệ"),
  questionBankIds: z.array(z.string().uuid()).min(1, "Vui lòng chọn ít nhất một câu hỏi"),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = addToExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    if (!(await canManageExam(user, parsed.data.examId))) {
      return NextResponse.json({ error: "Không có quyền truy cập đề thi đích" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();

    const { data: exam } = await supabase
      .from("exams")
      .select("id, title, instructions, current_version_id")
      .eq("id", parsed.data.examId)
      .eq("school_id", user.schoolId)
      .single();

    if (!exam) {
      return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    }

    // Load selected question bank items
    const { data: bankItems } = await supabase
      .from("question_bank_items")
      .select("*")
      .eq("school_id", user.schoolId)
      .eq("owner_id", user.id)
      .in("id", parsed.data.questionBankIds);

    if (!bankItems || bankItems.length === 0) {
      return NextResponse.json({ error: "Không tìm thấy câu hỏi hợp lệ trong ngân hàng" }, { status: 404 });
    }

    // Ensure an unlocked version exists
    let targetVersionId = exam.current_version_id;
    let existingCount = 0;

    if (targetVersionId) {
      const { data: ver } = await supabase
        .from("exam_versions")
        .select("id, version_number, is_locked")
        .eq("id", targetVersionId)
        .single();

      if (ver?.is_locked) {
        // Clone existing questions into a new unlocked version first
        const { data: newVer, error: newVerErr } = await supabase
          .from("exam_versions")
          .insert({
            school_id: user.schoolId,
            exam_id: exam.id,
            version_number: ver.version_number + 1,
            title: exam.title,
            instructions: exam.instructions,
            total_points: 0,
            is_locked: false,
            created_by: user.id,
          })
          .select("id")
          .single();

        if (newVerErr || !newVer) {
          return NextResponse.json(
            { error: newVerErr?.message ?? "Không thể tạo phiên bản đề thi mới" },
            { status: 400 }
          );
        }

        const { data: oldQuestions } = await supabase
          .from("questions")
          .select("*, question_options(*)")
          .eq("exam_version_id", ver.id)
          .order("order_index");

        for (const oq of oldQuestions ?? []) {
          const { data: clonedQ } = await supabase
            .from("questions")
            .insert({
              school_id: user.schoolId,
              exam_id: exam.id,
              exam_version_id: newVer.id,
              question_type: oq.question_type,
              order_index: oq.order_index,
              prompt_json: oq.prompt_json,
              prompt_text: oq.prompt_text,
              answer_key: oq.answer_key,
              explanation_json: oq.explanation_json,
              points: oq.points,
              difficulty: oq.difficulty,
              tags: oq.tags,
              metadata: oq.metadata,
            })
            .select("id")
            .single();

          if (clonedQ && Array.isArray(oq.question_options) && oq.question_options.length > 0) {
            await supabase.from("question_options").insert(
              oq.question_options.map((opt: Record<string, unknown>) => ({
                school_id: user.schoolId!,
                question_id: clonedQ.id,
                label: opt.label,
                content_json: opt.content_json,
                content_text: opt.content_text,
                match_target: opt.match_target,
                is_correct: opt.is_correct,
                order_index: opt.order_index,
              }))
            );
          }
          existingCount += 1;
        }

        targetVersionId = newVer.id;
        await supabase
          .from("exams")
          .update({ current_version_id: targetVersionId })
          .eq("id", exam.id);
      } else {
        const { count } = await supabase
          .from("questions")
          .select("id", { count: "exact", head: true })
          .eq("exam_version_id", targetVersionId);
        existingCount = count ?? 0;
      }
    } else {
      const { data: v1 } = await supabase
        .from("exam_versions")
        .insert({
          school_id: user.schoolId,
          exam_id: exam.id,
          version_number: 1,
          title: exam.title,
          instructions: exam.instructions,
          total_points: 0,
          is_locked: false,
          created_by: user.id,
        })
        .select("id")
        .single();
      targetVersionId = v1?.id ?? null;
      if (targetVersionId) {
        await supabase
          .from("exams")
          .update({ current_version_id: targetVersionId })
          .eq("id", exam.id);
      }
    }

    if (!targetVersionId) {
      return NextResponse.json({ error: "Không thể xác định phiên bản đề thi" }, { status: 400 });
    }

    let addedCount = 0;
    for (let idx = 0; idx < bankItems.length; idx += 1) {
      const item = bankItems[idx];
      const { data: insertedQ } = await supabase
        .from("questions")
        .insert({
          school_id: user.schoolId,
          exam_id: exam.id,
          exam_version_id: targetVersionId,
          question_type: item.question_type,
          order_index: existingCount + idx,
          prompt_json: item.prompt_json,
          prompt_text: item.prompt_text,
          answer_key: item.answer_key ?? {},
          explanation_json: item.explanation_json ?? null,
          points: item.points,
          difficulty: item.difficulty,
          tags: item.tags ?? [],
          metadata: {
            ...(item.metadata ?? {}),
            question_bank_item_id: item.id,
          },
        })
        .select("id")
        .single();

      if (insertedQ) {
        addedCount += 1;
        const opts = Array.isArray(item.options_json) ? item.options_json : [];
        if (opts.length > 0) {
          await supabase.from("question_options").insert(
            opts.map((opt: Record<string, unknown>, optIdx: number) => ({
              school_id: user.schoolId!,
              question_id: insertedQ.id,
              label: String(opt.label ?? String.fromCharCode(65 + optIdx)),
              content_json: opt.content_json ?? { type: "doc", content: [{ type: "paragraph" }] },
              content_text: String(opt.content_text ?? ""),
              match_target: opt.match_target ? String(opt.match_target) : null,
              is_correct: Boolean(opt.is_correct),
              order_index: Number(opt.order_index ?? optIdx),
            }))
          );
        }
      }
    }

    // Recalculate total points
    const { data: allQs } = await supabase
      .from("questions")
      .select("points")
      .eq("exam_version_id", targetVersionId);

    const totalPoints = (allQs ?? []).reduce((sum, q) => sum + Number(q.points ?? 0), 0);

    await supabase
      .from("exam_versions")
      .update({ total_points: totalPoints })
      .eq("id", targetVersionId);

    await supabase
      .from("exams")
      .update({ total_points: totalPoints })
      .eq("id", exam.id);

    return NextResponse.json({
      addedCount,
      examId: exam.id,
      versionId: targetVersionId,
      totalPoints,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
