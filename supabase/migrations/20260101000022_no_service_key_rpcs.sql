-- Migration 22: SECURITY DEFINER RPCs so all application routes and Server Components
-- operate cleanly with user-scoped credentials without requiring SUPABASE_SERVICE_ROLE_KEY.

BEGIN;

-- 1. Batch structural metadata for teacher assignment list
CREATE OR REPLACE FUNCTION public.get_teacher_class_assignments_meta(p_class_id uuid)
RETURNS TABLE (
  assignment_id uuid,
  exam_version_id uuid,
  maximum_exact jsonb,
  question_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE c.id = p_class_id
      AND c.school_id = v_school_id
  ) THEN
    RETURN;
  END IF;

  IF NOT (public.is_school_admin() OR public.is_teacher_of_class(p_class_id)) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    a.id AS assignment_id,
    a.exam_version_id,
    ev.maximum_exact,
    COALESCE(qc.q_count, 0)::integer AS question_count
  FROM public.assignments a
  LEFT JOIN public.exam_versions ev ON ev.id = a.exam_version_id
  LEFT JOIN (
    SELECT q.exam_version_id AS ev_id, COUNT(*)::integer AS q_count
    FROM public.questions q
    GROUP BY q.exam_version_id
  ) qc ON qc.ev_id = a.exam_version_id
  WHERE a.class_id = p_class_id
    AND a.school_id = v_school_id
    AND a.status <> 'archived';
END;
$$;

-- 2. Batch structural metadata for student assignment list (never leaks answers, keys, or passwords)
CREATE OR REPLACE FUNCTION public.get_student_class_assignments_meta(p_class_id uuid)
RETURNS TABLE (
  assignment_id uuid,
  exam_version_id uuid,
  maximum_exact jsonb,
  question_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL OR NOT public.is_student() THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE c.id = p_class_id
      AND c.school_id = v_school_id
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    a.id AS assignment_id,
    a.exam_version_id,
    ev.maximum_exact,
    COALESCE(qc.q_count, 0)::integer AS question_count
  FROM public.assignments a
  LEFT JOIN public.exam_versions ev ON ev.id = a.exam_version_id
  LEFT JOIN (
    SELECT q.exam_version_id AS ev_id, COUNT(*)::integer AS q_count
    FROM public.questions q
    GROUP BY q.exam_version_id
  ) qc ON qc.ev_id = a.exam_version_id
  WHERE a.class_id = p_class_id
    AND a.school_id = v_school_id
    AND a.status IN ('published', 'closed')
    AND public.can_student_access_assignment(a.id);
END;
$$;

-- 3. Released topic accuracy rows for /student/progress (respects release & prevent_answer_review locks)
CREATE OR REPLACE FUNCTION public.get_my_released_topic_accuracy(p_attempt_ids uuid[])
RETURNS TABLE (
  is_correct boolean,
  tags text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL OR p_attempt_ids IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    sa.is_correct,
    COALESCE(q.tags, ARRAY[]::text[]) AS tags
  FROM public.student_answers sa
  JOIN public.exam_attempts ea ON ea.id = sa.attempt_id
  JOIN public.assignments a ON a.id = ea.assignment_id
  JOIN public.questions q ON q.id = sa.question_id
  WHERE ea.id = ANY(p_attempt_ids)
    AND ea.student_id = auth.uid()
    AND ea.school_id = v_school_id
    AND ea.status IN ('submitted', 'auto_submitted', 'graded')
    AND COALESCE(a.prevent_answer_review, false) = false
    AND COALESCE(a.student_result_permission::text, '') <> 'none'
    AND (a.review_permissions->>'status') IS DISTINCT FROM 'false'
    AND (
      COALESCE(a.results_released, false)
      OR CASE COALESCE(a.result_release_mode::text, a.result_visibility::text)
        WHEN 'immediate' THEN true
        WHEN 'immediate_score_only' THEN true
        WHEN 'immediate_with_answers' THEN true
        WHEN 'scheduled' THEN a.result_release_at <= now()
        WHEN 'after_deadline' THEN a.due_at <= now()
        WHEN 'after_deadline_score_only' THEN a.due_at <= now()
        WHEN 'after_deadline_with_answers' THEN a.due_at <= now()
        ELSE false
      END
    )
    AND COALESCE(
      a.student_result_permission::text IN ('score_and_answers', 'score_answers_and_explanations'),
      a.results_released OR a.result_visibility::text IN ('immediate_with_answers', 'after_deadline_with_answers'),
      false
    );
END;
$$;

-- 4. Student self-leave active class membership
CREATE OR REPLACE FUNCTION public.student_leave_class(p_class_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
  v_member_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL OR NOT public.is_student() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền thực hiện');
  END IF;

  SELECT cm.id INTO v_member_id
  FROM public.class_members cm
  WHERE cm.class_id = p_class_id
    AND cm.school_id = v_school_id
    AND cm.student_id = auth.uid()
    AND cm.status = 'active'
  LIMIT 1;

  IF v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bạn không còn là thành viên hoạt động của lớp này');
  END IF;

  UPDATE public.class_members
  SET status = 'dropped'
  WHERE id = v_member_id
    AND student_id = auth.uid();

  RETURN jsonb_build_object('ok', true, 'classId', p_class_id);
END;
$$;

-- 5. Teacher delete (when 0 attempts) or archive (when >=1 attempts) assignment
CREATE OR REPLACE FUNCTION public.teacher_delete_or_archive_assignment(p_assignment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
  v_assign public.assignments%rowtype;
  v_attempt_count integer := 0;
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền truy cập');
  END IF;

  SELECT * INTO v_assign
  FROM public.assignments
  WHERE id = p_assignment_id
    AND school_id = v_school_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy bài tập');
  END IF;

  IF NOT (
    public.is_school_admin()
    OR (v_assign.class_id IS NOT NULL AND public.is_teacher_of_class(v_assign.class_id))
    OR v_assign.teacher_id = auth.uid()
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền thực hiện thao tác này');
  END IF;

  SELECT COUNT(*)::integer INTO v_attempt_count
  FROM public.exam_attempts
  WHERE assignment_id = p_assignment_id;

  IF v_attempt_count > 0 THEN
    UPDATE public.assignments
    SET status = 'archived'
    WHERE id = p_assignment_id;

    RETURN jsonb_build_object(
      'ok', true,
      'archived', true,
      'attemptCount', v_attempt_count,
      'message', 'Bài tập đã có lượt làm bài nên được lưu trữ để bảo toàn lịch sử học sinh.'
    );
  END IF;

  UPDATE public.assignment_drafts
  SET published_assignment_id = NULL
  WHERE published_assignment_id = p_assignment_id;

  DELETE FROM public.assignment_targets WHERE assignment_id = p_assignment_id;
  DELETE FROM public.assignment_files WHERE assignment_id = p_assignment_id;
  DELETE FROM public.assignment_student_status WHERE assignment_id = p_assignment_id;
  DELETE FROM public.assignments WHERE id = p_assignment_id;

  RETURN jsonb_build_object(
    'ok', true,
    'archived', false,
    'attemptCount', 0
  );
END;
$$;

-- 6. Teacher send assignment reminder notifications
CREATE OR REPLACE FUNCTION public.teacher_send_assignment_reminder(
  p_assignment_id uuid,
  p_student_ids uuid[],
  p_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
  v_assign public.assignments%rowtype;
  v_notif_id uuid;
  v_due_label text;
  v_body text;
  v_valid_students uuid[];
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền truy cập');
  END IF;

  SELECT * INTO v_assign
  FROM public.assignments
  WHERE id = p_assignment_id
    AND school_id = v_school_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy bài thi');
  END IF;

  IF NOT (
    public.is_school_admin()
    OR (v_assign.class_id IS NOT NULL AND public.is_teacher_of_class(v_assign.class_id))
    OR v_assign.teacher_id = auth.uid()
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bạn không có quyền gửi nhắc nhở');
  END IF;

  SELECT ARRAY_AGG(DISTINCT p.id) INTO v_valid_students
  FROM public.profiles p
  WHERE p.school_id = v_school_id
    AND p.id = ANY(COALESCE(p_student_ids, ARRAY[]::uuid[]));

  IF v_valid_students IS NULL OR array_length(v_valid_students, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy học sinh hợp lệ để nhắc nhở');
  END IF;

  v_due_label := CASE
    WHEN v_assign.due_at IS NOT NULL THEN ' (Hạn nộp: ' || to_char(v_assign.due_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') || ')'
    ELSE ''
  END;

  v_body := COALESCE(
    NULLIF(trim(COALESCE(p_message, '')), ''),
    'Vui lòng hoàn thành bài thi được giao "' || v_assign.title || '"' || v_due_label || '.'
  );

  INSERT INTO public.notifications (school_id, actor_id, type, title, body, link)
  VALUES (
    v_school_id,
    auth.uid(),
    'assignment_reminder',
    'Nhắc nhở: ' || v_assign.title,
    v_body,
    '/student/assignments/' || v_assign.id
  )
  RETURNING id INTO v_notif_id;

  INSERT INTO public.user_notifications (school_id, notification_id, user_id)
  SELECT v_school_id, v_notif_id, s_id
  FROM unnest(v_valid_students) AS s_id;

  RETURN jsonb_build_object('ok', true, 'sentCount', array_length(v_valid_students, 1));
END;
$$;

-- 7. Lookup active students in the teacher's school for class member invitation
CREATE OR REPLACE FUNCTION public.lookup_school_students_for_class_invite(p_class_id uuid)
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  student_code text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE c.id = p_class_id
      AND c.school_id = v_school_id
  ) THEN
    RETURN;
  END IF;

  IF NOT (public.is_school_admin() OR public.is_teacher_of_class(p_class_id)) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT DISTINCT
    p.id,
    p.email,
    p.full_name,
    p.student_code
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE p.school_id = v_school_id
    AND ur.school_id = v_school_id
    AND ur.role = 'student'
    AND ur.is_active = true;
END;
$$;

-- 8. Sync assignment_student_status & send graded notification for manual/document grading
CREATE OR REPLACE FUNCTION public.teacher_complete_manual_grading(
  p_attempt_id uuid,
  p_official_score numeric,
  p_assignment_title text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_school_id uuid := public.current_user_school_id();
  v_attempt public.exam_attempts%rowtype;
  v_assign public.assignments%rowtype;
  v_notif_id uuid;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL OR v_school_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền thực hiện');
  END IF;

  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE id = p_attempt_id
    AND school_id = v_school_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy bài nộp');
  END IF;

  SELECT * INTO v_assign
  FROM public.assignments
  WHERE id = v_attempt.assignment_id
    AND school_id = v_school_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy bài tập');
  END IF;

  IF NOT (
    public.is_school_admin()
    OR v_assign.teacher_id = auth.uid()
    OR (v_assign.class_id IS NOT NULL AND public.is_teacher_of_class(v_assign.class_id))
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bạn không có quyền chấm bài này');
  END IF;

  UPDATE public.assignment_student_status
  SET status = 'graded',
      best_score = p_official_score,
      last_activity_at = v_now
  WHERE assignment_id = v_attempt.assignment_id
    AND student_id = v_attempt.student_id
    AND school_id = v_school_id;

  INSERT INTO public.notifications (school_id, actor_id, type, title, body, link)
  VALUES (
    v_school_id,
    auth.uid(),
    'attempt_graded',
    'Đã chấm và trả bài: ' || COALESCE(NULLIF(trim(COALESCE(p_assignment_title, '')), ''), v_assign.title),
    'Giáo viên đã hoàn tất việc xem xét, chấm điểm và trả bài của bạn.',
    '/student/results/' || p_attempt_id
  )
  RETURNING id INTO v_notif_id;

  INSERT INTO public.user_notifications (school_id, notification_id, user_id)
  VALUES (v_school_id, v_notif_id, v_attempt.student_id);

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.get_teacher_class_assignments_meta(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_teacher_class_assignments_meta(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_student_class_assignments_meta(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_class_assignments_meta(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_released_topic_accuracy(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_released_topic_accuracy(uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.student_leave_class(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_leave_class(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.teacher_delete_or_archive_assignment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_delete_or_archive_assignment(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.teacher_send_assignment_reminder(uuid, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_send_assignment_reminder(uuid, uuid[], text) TO authenticated;

REVOKE ALL ON FUNCTION public.lookup_school_students_for_class_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_school_students_for_class_invite(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.teacher_complete_manual_grading(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_complete_manual_grading(uuid, numeric, text) TO authenticated;

COMMIT;
