import { isInteractiveMode } from "@/features/grading/interactive-mode";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessAssignment, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { OBJECTIVE_QUESTION_TYPES } from "@/constants/app";
import { computeOfficialScore, type ScoringMethod } from "@/features/grading/exam-policies";
import type { QuestionType } from "@/types/database";

const submitGradingSchema = z.object({
  overallFeedback: z.string().trim().max(3000).optional(),
  directScore: z.coerce.number().min(0).max(1000).optional(),
  directMaxScore: z.coerce.number().min(0.5).max(1000).optional(),
  items: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        pointsAwarded: z.coerce.number().min(0).max(1000),
        feedback: z.string().trim().max(2000).optional(),
      })
    )
    .default([]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: attemptId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = submitGradingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu chấm điểm không hợp lệ" },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: attempt } = await supabase
      .from("exam_attempts")
      .select("*, assignment:assignments(id, title, teacher_id, scoring_method, assignment_mode)")
      .eq("id", attemptId)
      .eq("school_id", user.schoolId)
      .maybeSingle();

    if (!attempt) {
      return NextResponse.json({ error: "Không tìm thấy bài nộp" }, { status: 404 });
    }

    if (attempt.status === "in_progress") {
      return NextResponse.json(
        { error: "Không thể chấm điểm hoặc xem chi tiết khi học sinh đang thi." },
        { status: 403 }
      );
    }

    if (!(await canAccessAssignment(user, attempt.assignment_id))) {
      return NextResponse.json({ error: "Bạn không có quyền chấm bài nộp này" }, { status: 403 });
    }

    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );
    const admin = hasServiceKey ? createSupabaseAdminClient() : supabase;
    if(attempt.exam_version_id && isInteractiveMode((Array.isArray(attempt.assignment)?attempt.assignment[0]:attempt.assignment)?.assignment_mode)){
      const {data:types,error}=await admin.from("questions").select("question_type").eq("exam_version_id",attempt.exam_version_id);
      if(error) throw error;
      if(types.length && types.every(q=>!["essay","file_upload","short_answer"].includes(q.question_type))) return NextResponse.json({error:"Bài trắc nghiệm được chấm tự động."},{status:409});
    }
    const nowIso = new Date().toISOString();

    let autoScore = 0;
    let manualScore = 0;
    let maxScore = Number(attempt.max_score ?? 10);

    if (attempt.exam_version_id && parsed.data.items.length > 0) {
      const { data: questions } = await admin
        .from("questions")
        .select("id, question_type, points")
        .eq("exam_version_id", attempt.exam_version_id)
        .eq("school_id", user.schoolId);

      const { data: existingAnswers } = await admin
        .from("student_answers")
        .select("*")
        .eq("attempt_id", attemptId)
        .eq("school_id", user.schoolId);

      const existingMap = new Map(
        (existingAnswers ?? []).map((a) => [a.question_id as string, a])
      );
      const questionMap = new Map((questions ?? []).map((q) => [q.id as string, q]));

      for (const item of parsed.data.items) {
        const q = questionMap.get(item.questionId);
        if (!q) continue;

        const maxPts = Number(q.points ?? 0);
        const clampedScore = Math.min(Math.max(0, Number(item.pointsAwarded)), maxPts);
        const prev = existingMap.get(item.questionId);
        const prevScore =
          prev?.points_awarded !== null && prev?.points_awarded !== undefined
            ? Number(prev.points_awarded)
            : null;

        await admin.from("student_answers").upsert(
          {
            school_id: user.schoolId,
            attempt_id: attemptId,
            question_id: item.questionId,
            answer_data: prev?.answer_data ?? {},
            is_flagged: prev?.is_flagged ?? false,
            is_correct: clampedScore >= maxPts && maxPts > 0,
            points_awarded: clampedScore,
            max_points: maxPts,
            grader_feedback: item.feedback || null,
            graded_by: user.id,
            graded_at: nowIso,
          },
          { onConflict: "attempt_id,question_id" }
        );

        if (prevScore !== clampedScore || item.feedback) {
          await admin.from("grading_records").insert({
            school_id: user.schoolId,
            attempt_id: attemptId,
            question_id: item.questionId,
            grader_id: user.id,
            previous_score: prevScore,
            new_score: clampedScore,
            feedback: item.feedback || null,
            grading_type: OBJECTIVE_QUESTION_TYPES.includes(q.question_type as QuestionType)
              ? "adjustment"
              : "manual",
          });
        }
      }

      const { data: refreshedAnswers } = await admin
        .from("student_answers")
        .select("question_id, points_awarded")
        .eq("attempt_id", attemptId)
        .eq("school_id", user.schoolId);

      for (const ans of refreshedAnswers ?? []) {
        const q = questionMap.get(ans.question_id);
        const pts = Number(ans.points_awarded ?? 0);
        if (q && OBJECTIVE_QUESTION_TYPES.includes(q.question_type as QuestionType)) {
          autoScore += pts;
        } else {
          manualScore += pts;
        }
      }
      if (parsed.data.directScore !== undefined) {
        // Optional extra score for file upload / mixed deliverable
        manualScore += Number(parsed.data.directScore);
      }
    } else if (parsed.data.directScore !== undefined) {
      maxScore = Number(parsed.data.directMaxScore ?? attempt.max_score ?? 10) || 10;
      manualScore = Math.min(Math.max(0, Number(parsed.data.directScore)), maxScore);

      await admin.from("grading_records").insert({
        school_id: user.schoolId,
        attempt_id: attemptId,
        question_id: null,
        grader_id: user.id,
        previous_score: Number(attempt.total_score ?? 0),
        new_score: manualScore,
        feedback: parsed.data.overallFeedback || null,
        grading_type: "manual",
      });
    }

    const totalScore = autoScore + manualScore;

    const { data: updatedAttempt, error: upErr } = await admin
      .from("exam_attempts")
      .update({
        status: "graded",
        graded_at: nowIso,
        auto_score: autoScore,
        manual_score: manualScore,
        total_score: totalScore,
        max_score: maxScore,
        teacher_feedback: parsed.data.overallFeedback || null,
      })
      .eq("id", attemptId)
      .select("*")
      .single();

    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 400 });
    }

    const assignmentObj = Array.isArray(attempt.assignment)
      ? attempt.assignment[0]
      : attempt.assignment;

    const { data: allStudentAttempts } = await admin
      .from("exam_attempts")
      .select("total_score, attempt_number")
      .eq("assignment_id", attempt.assignment_id)
      .eq("student_id", attempt.student_id)
      .in("status", ["submitted", "auto_submitted", "graded"])
      .order("attempt_number", { ascending: true });

    const scoringMethod = (assignmentObj?.scoring_method ?? "highest") as ScoringMethod;
    const officialScore =
      computeOfficialScore(
        (allStudentAttempts ?? []).map((r) => Number(r.total_score ?? 0)),
        scoringMethod
      ) ?? totalScore;

    await supabase.rpc("teacher_complete_manual_grading", {
      p_attempt_id: attemptId,
      p_official_score: officialScore,
      p_assignment_title: assignmentObj?.title ?? null,
    });

    return NextResponse.json({ attempt: updatedAttempt });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Chấm điểm thất bại" },
      { status: 500 }
    );
  }
}
