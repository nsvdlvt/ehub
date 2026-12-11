import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/session";
import { canAccessClass, canManageExam, hasRole, isSchoolAdmin } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createAssignmentSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserContext();
    if (!user || !user.schoolId || (!hasRole(user, "teacher") && !isSchoolAdmin(user))) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu tạo bài tập không hợp lệ" },
        { status: 400 }
      );
    }

    const targetClassId = parsed.data.classId ?? parsed.data.classIds[0];
    if (!targetClassId) {
      return NextResponse.json(
        { error: "Bài tập phải được tạo bên trong một lớp học cụ thể." },
        { status: 400 }
      );
    }

    if (!(await canAccessClass(user, targetClassId))) {
      return NextResponse.json(
        { error: "Bạn không có quyền giao bài cho lớp học này." },
        { status: 403 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const status = parsed.data.publishImmediately ? "published" : "draft";
    const assignmentMode = parsed.data.assignmentMode ?? "interactive";
    const inlineQuestions = parsed.data.questions ?? [];
    const attachedFiles = parsed.data.files ?? [];

    let examId: string | null = parsed.data.examId ?? null;
    let examVersionId: string | null = null;

    if (examId) {
      if (!(await canManageExam(user, examId))) {
        return NextResponse.json({ error: "Không có quyền truy cập đề thi" }, { status: 403 });
      }

      const { data: exam } = await supabase
        .from("exams")
        .select("id, current_version_id, status")
        .eq("id", examId)
        .eq("school_id", user.schoolId)
        .single();

      if (!exam || !exam.current_version_id) {
        return NextResponse.json(
          { error: "Đề thi đã chọn chưa có phiên bản câu hỏi hoạt động." },
          { status: 400 }
        );
      }

      const { count: questionCount } = await supabase
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("exam_version_id", exam.current_version_id);

      if (!questionCount || questionCount === 0) {
        return NextResponse.json(
          { error: "Vui lòng thêm ít nhất một câu hỏi trước khi giao bài." },
          { status: 400 }
        );
      }

      await supabase
        .from("exam_versions")
        .update({ is_locked: true, locked_at: new Date().toISOString() })
        .eq("id", exam.current_version_id);

      if (exam.status === "draft") {
        await supabase.from("exams").update({ status: "published" }).eq("id", exam.id);
      }
      examVersionId = exam.current_version_id;
    } else if (inlineQuestions.length > 0) {
      // Create backing exam + locked version + ordered questions + options automatically
      const totalPoints = inlineQuestions.reduce((s, q) => s + Number(q.points || 0), 0);

      const { data: newExam, error: examErr } = await supabase
        .from("exams")
        .insert({
          school_id: user.schoolId,
          class_id: targetClassId,
          owner_id: user.id,
          title: parsed.data.title,
          description: parsed.data.description || null,
          instructions: parsed.data.instructions || null,
          default_duration_minutes: parsed.data.durationMinutes,
          total_points: totalPoints,
          status: status === "published" ? "published" : "draft",
        })
        .select("id")
        .single();

      if (examErr || !newExam) {
        return NextResponse.json(
          { error: examErr?.message ?? "Không thể tạo bộ câu hỏi bài tập" },
          { status: 400 }
        );
      }

      const { data: newVer, error: verErr } = await supabase
        .from("exam_versions")
        .insert({
          school_id: user.schoolId,
          exam_id: newExam.id,
          version_number: 1,
          title: parsed.data.title,
          instructions: parsed.data.instructions || null,
          total_points: totalPoints,
          is_locked: false,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (verErr || !newVer) {
        return NextResponse.json(
          { error: verErr?.message ?? "Không thể tạo phiên bản câu hỏi" },
          { status: 400 }
        );
      }

      for (let idx = 0; idx < inlineQuestions.length; idx += 1) {
        const q = inlineQuestions[idx];
        const { data: insertedQ, error: qErr } = await supabase
          .from("questions")
          .insert({
            school_id: user.schoolId,
            exam_id: newExam.id,
            exam_version_id: newVer.id,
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
      }

      await supabase
        .from("exams")
        .update({ current_version_id: newVer.id })
        .eq("id", newExam.id);

      await supabase
        .from("exam_versions")
        .update({ is_locked: true, locked_at: new Date().toISOString() })
        .eq("id", newVer.id);

      examId = newExam.id;
      examVersionId = newVer.id;
    } else if (assignmentMode === "interactive") {
      return NextResponse.json(
        { error: "Chế độ câu hỏi tương tác yêu cầu ít nhất 1 câu hỏi hoặc chọn bộ đề có sẵn." },
        { status: 400 }
      );
    }

    if (
      (assignmentMode === "original_document" || assignmentMode === "mixed") &&
      attachedFiles.length === 0
    ) {
      return NextResponse.json(
        { error: "Vui lòng tải lên ít nhất một file đề gốc cho chế độ tài liệu." },
        { status: 400 }
      );
    }

    const { data: assignment, error: assignErr } = await supabase
      .from("assignments")
      .insert({
        school_id: user.schoolId,
        class_id: targetClassId,
        assignment_kind: parsed.data.assignmentKind ?? "assignment",
        assignment_mode: assignmentMode,
        exam_id: examId,
        exam_version_id: examVersionId,
        teacher_id: user.id,
        title: parsed.data.title,
        description: parsed.data.description || null,
        instructions: parsed.data.instructions || null,
        starts_at: parsed.data.startsAt || null,
        due_at: parsed.data.dueAt || null,
        is_timed: parsed.data.isTimed,
        duration_minutes: parsed.data.durationMinutes,
        max_attempts: parsed.data.maxAttempts,
        allow_early_submit: parsed.data.allowEarlySubmit,
        auto_submit_on_expire: parsed.data.autoSubmitOnExpire,
        allow_late_submission: parsed.data.allowLateSubmission,
        allow_resubmission: parsed.data.allowResubmission,
        max_files: parsed.data.maxFiles,
        max_file_size_mb: parsed.data.maxFileSizeMb,
        allowed_file_types: parsed.data.allowedFileTypes,
        shuffle_questions: parsed.data.shuffleQuestions,
        shuffle_options: parsed.data.shuffleOptions,
        result_visibility: parsed.data.resultVisibility,
        show_feedback: parsed.data.showFeedback,
        source_import_id: parsed.data.sourceImportId || null,
        status,
        published_at: status === "published" ? new Date().toISOString() : null,
      })
      .select("*")
      .single();

    if (assignErr || !assignment) {
      return NextResponse.json(
        { error: assignErr?.message ?? "Không thể tạo bài tập" },
        { status: 400 }
      );
    }

    // Persist assignment_files rows when attached
    if (attachedFiles.length > 0) {
      const { error: fileErr } = await supabase.from("assignment_files").insert(
        attachedFiles.map((f) => ({
          school_id: user.schoolId!,
          assignment_id: assignment.id,
          uploaded_by: user.id,
          storage_bucket: f.storageBucket,
          storage_path: f.storagePath,
          file_name: f.fileName,
          mime_type: f.mimeType,
          file_size: f.fileSize,
          file_role: f.fileRole,
        }))
      );
      if (fileErr) {
        return NextResponse.json({ error: fileErr.message }, { status: 400 });
      }
    }

    // Scope targets strictly to members of targetClassId
    const { data: classMembers } = await supabase
      .from("class_members")
      .select("student_id")
      .eq("school_id", user.schoolId)
      .eq("status", "active")
      .eq("class_id", targetClassId);

    const classMemberIds = new Set((classMembers ?? []).map((m) => m.student_id));
    const filteredStudentIds = parsed.data.studentIds.filter((sid) =>
      classMemberIds.has(sid)
    );

    const targetRows: Array<{
      school_id: string;
      assignment_id: string;
      target_type: "class" | "student";
      class_id: string | null;
      student_id: string | null;
    }> =
      filteredStudentIds.length > 0
        ? filteredStudentIds.map((studentId) => ({
            school_id: user.schoolId!,
            assignment_id: assignment.id,
            target_type: "student",
            class_id: null,
            student_id: studentId,
          }))
        : [
            {
              school_id: user.schoolId!,
              assignment_id: assignment.id,
              target_type: "class",
              class_id: targetClassId,
              student_id: null,
            },
          ];

    const { error: targetErr } = await supabase
      .from("assignment_targets")
      .insert(targetRows);

    if (targetErr) {
      return NextResponse.json({ error: targetErr.message }, { status: 400 });
    }

    const studentList =
      filteredStudentIds.length > 0
        ? filteredStudentIds
        : Array.from(classMemberIds);

    const hasServiceKey = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    );

    if (studentList.length > 0 && hasServiceKey) {
      const admin = createSupabaseAdminClient();

      await admin.from("assignment_student_status").upsert(
        studentList.map((studentId) => ({
          school_id: user.schoolId!,
          assignment_id: assignment.id,
          student_id: studentId,
          status: "not_started",
        })),
        { onConflict: "assignment_id,student_id" }
      );

      if (status === "published") {
        const { data: clsRow } = await admin
          .from("classes")
          .select("code")
          .eq("id", targetClassId)
          .maybeSingle();
        const classSlug = clsRow?.code ?? targetClassId;
        const { data: notif } = await admin
          .from("notifications")
          .insert({
            school_id: user.schoolId,
            actor_id: user.id,
            type: "assignment_published",
            title: `Bài tập mới: ${assignment.title}`,
            body: parsed.data.isTimed
              ? `Thời lượng: ${assignment.duration_minutes} phút. Mở trong lớp học để làm bài.`
              : `Bài tập mới trong lớp. Mở trong lớp học để xem và nộp bài.`,
            link: `/student/classes/${classSlug}/assignments/${assignment.id}`,
          })
          .select("id")
          .single();

        if (notif) {
          await admin.from("user_notifications").insert(
            studentList.map((studentId) => ({
              school_id: user.schoolId!,
              notification_id: notif.id,
              user_id: studentId,
            }))
          );
        }
      }
    }

    await supabase.from("audit_logs").insert({
      school_id: user.schoolId,
      actor_id: user.id,
      action: "assignment.created",
      entity_type: "assignment",
      entity_id: assignment.id,
      metadata: { title: assignment.title, status, assignment_mode: assignmentMode },
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi máy chủ" },
      { status: 500 }
    );
  }
}
