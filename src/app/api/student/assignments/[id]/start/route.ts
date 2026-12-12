import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessAssignment, hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifyAssignmentPassword } from "@/lib/security/assignment-password";
import { finalizeAndGradeAttempt } from "@/features/submissions/submit-attempt";
import {
  buildOptionOrderMap,
  shuffleQuestionsPreservingReadingGroups,
  shuffleWithinReadingGroups,
} from "@/features/grading/exam-policies";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: assignmentId } = await context.params;
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || !hasRole(user, "student")) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    if (!(await canAccessAssignment(user, assignmentId))) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập bài tập này" }, { status: 403 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: assignment } = await supabase
      .from("assignments")
      .select("*")
      .eq("id", assignmentId)
      .eq("school_id", user.schoolId)
      .single();

    if (!assignment) {
      return NextResponse.json({ error: "Không tìm thấy bài tập" }, { status: 404 });
    }

    if (assignment.status !== "published") {
      return NextResponse.json(
        { error: "Bài tập này hiện không mở để làm bài." },
        { status: 400 }
      );
    }

    const now = new Date();
    if (assignment.starts_at && new Date(assignment.starts_at) > now) {
      return NextResponse.json(
        { error: "Bài tập này chưa đến giờ bắt đầu." },
        { status: 400 }
      );
    }

    if (
      assignment.due_at &&
      new Date(assignment.due_at) < now &&
      !assignment.allow_late_submission
    ) {
      return NextResponse.json(
        { error: "Đã quá hạn nộp và bài tập không cho phép nộp muộn." },
        { status: 400 }
      );
    }

    // Resume existing in-progress attempt if present (and auto-finalize if already expired)
    const { data: existingAttempts } = await supabase
      .from("exam_attempts")
      .select("id, attempt_number, status, expires_at")
      .eq("assignment_id", assignmentId)
      .eq("student_id", user.id)
      .order("attempt_number", { ascending: false });

    const inProgress = (existingAttempts ?? []).find(
      (a) => a.status === "in_progress"
    );
    if (inProgress) {
      if (
        assignment.is_timed &&
        assignment.auto_submit_on_expire !== false &&
        inProgress.expires_at &&
        new Date(inProgress.expires_at) <= now
      ) {
        await finalizeAndGradeAttempt({
          attemptId: inProgress.id,
          schoolId: user.schoolId,
          submissionMode: "auto_submitted",
        });
      } else {
        return NextResponse.json({ attemptId: inProgress.id });
      }
    }

    const completedCount = (existingAttempts ?? []).length;
    if (completedCount > 0 && !assignment.allow_resubmission && completedCount >= assignment.max_attempts) {
      return NextResponse.json(
        { error: "Bạn đã hoàn thành và hết số lượt nộp cho bài tập này." },
        { status: 400 }
      );
    }
    if (completedCount >= assignment.max_attempts) {
      return NextResponse.json(
        { error: "Bạn đã hết số lượt làm bài cho phép cho bài tập này." },
        { status: 400 }
      );
    }

    // Server-side assignment password enforcement
    if (assignment.password_enabled && assignment.password_hash) {
      const body = (await request.json().catch(() => ({}))) as { password?: string };
      const entered = typeof body.password === "string" ? body.password.trim() : "";
      if (!entered) {
        return NextResponse.json(
          { error: "Bài thi yêu cầu nhập mật khẩu để bắt đầu.", requiresPassword: true },
          { status: 403 }
        );
      }
      if (!verifyAssignmentPassword(entered, assignment.password_hash)) {
        return NextResponse.json(
          { error: "Mật khẩu vào bài thi không chính xác.", requiresPassword: true },
          { status: 403 }
        );
      }
    }

    let orderedIds: string[] = [];
    let optionOrderMap: Record<string, string[]> = {};
    let maxScore = 10;

    if (assignment.exam_version_id) {
      const { data: qMetaRaw } = await supabase.rpc(
        "get_assignment_question_meta_for_start",
        { p_assignment_id: assignmentId }
      );
      const questions = Array.isArray(qMetaRaw)
        ? (qMetaRaw as Array<{
            id: string;
            points: number;
            reading_group_id: string | null;
            option_ids?: string[];
          }>)
        : [];
      const groupShuffle = (assignment.group_shuffle ?? undefined) as Record<string, { questions?: boolean; options?: boolean }> | undefined;
      const ordered = shuffleWithinReadingGroups(
        questions,
        (id) => groupShuffle?.[id]?.questions ?? (groupShuffle !== undefined && assignment.shuffle_questions)
      );
      orderedIds = assignment.shuffle_questions
        ? shuffleQuestionsPreservingReadingGroups(ordered)
        : ordered.map((q) => q.id);

      optionOrderMap = buildOptionOrderMap(questions.filter((q) =>
        (q.reading_group_id ? groupShuffle?.[q.reading_group_id]?.options : undefined) ?? assignment.shuffle_options
      ));

      const sumPts = questions.reduce((sum, q) => sum + Number(q.points ?? 0), 0);
      if (questions.length > 0) maxScore = sumPts;
    }

    let effectiveExpiresAt: Date;
    if (assignment.is_timed) {
      const durationEnd = new Date(
        now.getTime() + Number(assignment.duration_minutes || 45) * 60 * 1000
      );
      if (
        assignment.due_at &&
        !assignment.allow_late_submission &&
        new Date(assignment.due_at) < durationEnd
      ) {
        effectiveExpiresAt = new Date(assignment.due_at);
      } else {
        effectiveExpiresAt = durationEnd;
      }
    } else if (assignment.due_at && !assignment.allow_late_submission) {
      effectiveExpiresAt = new Date(assignment.due_at);
    } else {
      effectiveExpiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    }

    const { data: attempt, error: insertErr } = await supabase
      .from("exam_attempts")
      .insert({
        school_id: user.schoolId,
        assignment_id: assignmentId,
        exam_version_id: assignment.exam_version_id,
        student_id: user.id,
        attempt_number: completedCount + 1,
        status: "in_progress",
        started_at: now.toISOString(),
        expires_at: effectiveExpiresAt.toISOString(),
        max_score: maxScore,
        question_order: orderedIds,
        option_order_map: optionOrderMap,
        last_heartbeat_at: now.toISOString(),
      })
      .select("id")
      .single();

    if (insertErr || !attempt) {
      return NextResponse.json(
        { error: insertErr?.message ?? "Không thể bắt đầu lượt làm bài" },
        { status: 400 }
      );
    }

    await Promise.all([
      supabase.rpc("upsert_my_assignment_progress", {
        p_assignment_id: assignmentId,
        p_status: "in_progress",
        p_attempts_used: completedCount + 1,
        p_latest_attempt_id: attempt.id,
      }),
      supabase.rpc("record_my_monitoring_event", {
        p_attempt_id: attempt.id,
        p_event_type: "ATTEMPT_STARTED",
        p_occurred_at: now.toISOString(),
        p_metadata: {
          fullscreen_monitoring: Boolean(assignment.fullscreen_monitoring),
          attempt_number: completedCount + 1,
        },
      }),
    ]);

    return NextResponse.json({ attemptId: attempt.id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
