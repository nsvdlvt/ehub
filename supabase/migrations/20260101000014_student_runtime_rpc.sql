-- =============================================================================
-- Migration 0014: Student Runtime RPCs (Zero Service-Role Dependency)
-- Safely provides assignment overview metadata, start question IDs, progress
-- upsert, and atomic server-side submission/grading inside Postgres RLS boundaries.
-- =============================================================================

-- 1. Assignment Overview Metadata for Enrolled Student
create or replace function public.get_student_assignment_overview_meta(p_assignment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_assign record;
  v_exam record;
  v_teacher_name text;
  v_subject_name text;
  v_q_count integer := 0;
  v_q_sum numeric := 0;
begin
  if not public.can_student_access_assignment(p_assignment_id) then
    return null;
  end if;

  select * into v_assign
  from public.assignments
  where id = p_assignment_id;

  if not found then
    return null;
  end if;

  select full_name into v_teacher_name
  from public.profiles
  where id = v_assign.teacher_id;

  if v_assign.exam_id is not null then
    select e.*, s.name as subj_name
    into v_exam
    from public.exams e
    left join public.subjects s on s.id = e.subject_id
    where e.id = v_assign.exam_id;
    v_subject_name := v_exam.subj_name;
  end if;

  if v_assign.exam_version_id is not null then
    select count(*)::integer, coalesce(sum(points), 0)
    into v_q_count, v_q_sum
    from public.questions
    where exam_version_id = v_assign.exam_version_id;
  end if;

  return jsonb_build_object(
    'teacher_name', coalesce(v_teacher_name, 'Giáo viên'),
    'subject_name', v_subject_name,
    'exam_title', coalesce(v_exam.title, v_assign.title),
    'exam_description', coalesce(v_assign.description, v_exam.description),
    'exam_instructions', coalesce(v_assign.instructions, v_exam.instructions),
    'question_count', v_q_count,
    'total_points', case when v_q_count > 0 then v_q_sum else coalesce(v_exam.total_points, 0) end
  );
end;
$function$;

-- 2. Question IDs + Points ONLY (no prompts, options, or answer keys) for /start
create or replace function public.get_assignment_question_meta_for_start(p_assignment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_version_id uuid;
  v_result jsonb;
begin
  if not public.can_student_access_assignment(p_assignment_id) then
    raise exception 'Access denied to assignment';
  end if;

  select exam_version_id into v_version_id
  from public.assignments
  where id = p_assignment_id;

  if v_version_id is null then
    return '[]'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', q.id, 'points', q.points)
      order by q.order_index asc
    ),
    '[]'::jsonb
  )
  into v_result
  from public.questions q
  where q.exam_version_id = v_version_id;

  return v_result;
end;
$function$;

-- 3. Upsert current student's assignment_student_status safely
create or replace function public.upsert_my_assignment_progress(
  p_assignment_id uuid,
  p_status text,
  p_attempts_used integer,
  p_latest_attempt_id uuid
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_school_id uuid;
begin
  if v_uid is null or not public.can_student_access_assignment(p_assignment_id) then
    raise exception 'Access denied';
  end if;

  select school_id into v_school_id
  from public.assignments
  where id = p_assignment_id;

  insert into public.assignment_student_status (
    school_id, assignment_id, student_id, status, attempts_used, latest_attempt_id, last_activity_at
  ) values (
    v_school_id, p_assignment_id, v_uid, p_status, p_attempts_used, p_latest_attempt_id, now()
  )
  on conflict (assignment_id, student_id)
  do update set
    status = excluded.status,
    attempts_used = excluded.attempts_used,
    latest_attempt_id = excluded.latest_attempt_id,
    last_activity_at = excluded.last_activity_at;
end;
$function$;

-- 4. Atomic Server-Side Submit & Auto-Grade for Student without Service Key
create or replace function public.finalize_and_grade_my_attempt(
  p_attempt_id uuid,
  p_submission_mode text default 'submitted',
  p_student_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_attempt record;
  v_assign record;
  v_q record;
  v_ans record;
  v_auto_score numeric := 0;
  v_max_score numeric := 0;
  v_q_count integer := 0;
  v_files_count integer := 0;
  v_has_manual boolean := false;
  v_is_correct boolean;
  v_pts_awarded numeric;
  v_correct_opt_id text;
  v_selected_opt_id text;
  v_correct_ids text[];
  v_selected_ids text[];
  v_accepted text[];
  v_text_ans text;
  v_final_status text;
  v_notif_id uuid;
  v_class_slug text;
begin
  if v_uid is null then
    raise exception 'Unauthenticated';
  end if;

  select * into v_attempt
  from public.exam_attempts
  where id = p_attempt_id
    and student_id = v_uid
    and school_id = public.current_user_school_id();

  if not found then
    raise exception 'Attempt not found or access denied';
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'already_submitted', true,
      'status', v_attempt.status,
      'total_score', v_attempt.total_score,
      'max_score', v_attempt.max_score
    );
  end if;

  select id, assignment_mode, title, teacher_id, class_id
  into v_assign
  from public.assignments
  where id = v_attempt.assignment_id;

  select count(*)::integer into v_files_count
  from public.submission_files
  where attempt_id = v_attempt.id;

  v_has_manual := (v_assign.assignment_mode = 'original_document') or (v_files_count > 0);

  if v_attempt.exam_version_id is not null then
    for v_q in
      select id, question_type, points, answer_key
      from public.questions
      where exam_version_id = v_attempt.exam_version_id
        and school_id = v_attempt.school_id
      order by order_index asc
    loop
      v_q_count := v_q_count + 1;
      v_max_score := v_max_score + coalesce(v_q.points, 0);
      v_is_correct := null;
      v_pts_awarded := null;

      select * into v_ans
      from public.student_answers
      where attempt_id = v_attempt.id
        and question_id = v_q.id;

      if v_q.question_type = 'single_choice' then
        v_selected_opt_id := v_ans.answer_data->>'selected_option_id';
        select o.id::text into v_correct_opt_id
        from public.question_options o
        where o.question_id = v_q.id and o.is_correct = true
        order by o.order_index asc
        limit 1;

        if v_correct_opt_id is null then
          v_correct_opt_id := v_q.answer_key->>'correct_option_id';
        end if;

        if v_correct_opt_id is not null then
          v_is_correct := (v_selected_opt_id is not null and v_selected_opt_id = v_correct_opt_id);
          v_pts_awarded := case when v_is_correct then v_q.points else 0 end;
          v_auto_score := v_auto_score + v_pts_awarded;
        else
          v_has_manual := true;
        end if;

      elsif v_q.question_type = 'multiple_choice' then
        select coalesce(array_agg(o.id::text order by o.id::text), '{}')
        into v_correct_ids
        from public.question_options o
        where o.question_id = v_q.id and o.is_correct = true;

        select coalesce(array_agg(val order by val), '{}')
        into v_selected_ids
        from jsonb_array_elements_text(coalesce(v_ans.answer_data->'selected_option_ids', '[]'::jsonb)) as val;

        if array_length(v_correct_ids, 1) > 0 then
          v_is_correct := (v_selected_ids = v_correct_ids);
          v_pts_awarded := case when v_is_correct then v_q.points else 0 end;
          v_auto_score := v_auto_score + v_pts_awarded;
        else
          v_has_manual := true;
        end if;

      elsif v_q.question_type = 'true_false' then
        if (v_q.answer_key ? 'boolean_value') then
          v_is_correct := ((v_ans.answer_data->>'boolean_value')::boolean = (v_q.answer_key->>'boolean_value')::boolean);
          v_pts_awarded := case when v_is_correct then v_q.points else 0 end;
          v_auto_score := v_auto_score + v_pts_awarded;
        else
          v_selected_opt_id := v_ans.answer_data->>'selected_option_id';
          select o.id::text into v_correct_opt_id
          from public.question_options o
          where o.question_id = v_q.id and o.is_correct = true
          limit 1;
          if v_correct_opt_id is not null then
            v_is_correct := (v_selected_opt_id is not null and v_selected_opt_id = v_correct_opt_id);
            v_pts_awarded := case when v_is_correct then v_q.points else 0 end;
            v_auto_score := v_auto_score + v_pts_awarded;
          else
            v_has_manual := true;
          end if;
        end if;

      elsif v_q.question_type in ('fill_in_blank', 'short_answer') then
        v_text_ans := lower(btrim(coalesce(v_ans.answer_data->>'text_value', '')));
        select coalesce(array_agg(lower(btrim(val))), '{}')
        into v_accepted
        from jsonb_array_elements_text(coalesce(v_q.answer_key->'accepted_answers', '[]'::jsonb)) as val;

        if array_length(v_accepted, 1) > 0 then
          v_is_correct := (v_text_ans <> '' and v_text_ans = any(v_accepted));
          v_pts_awarded := case when v_is_correct then v_q.points else 0 end;
          v_auto_score := v_auto_score + v_pts_awarded;
        else
          v_has_manual := true;
        end if;

      else
        -- essay, file_upload, matching, ordering requiring manual or detailed review
        v_has_manual := true;
      end if;

      insert into public.student_answers (
        school_id, attempt_id, question_id, answer_data, is_flagged,
        is_correct, points_awarded, max_points, graded_at
      ) values (
        v_attempt.school_id,
        v_attempt.id,
        v_q.id,
        coalesce(v_ans.answer_data, '{}'::jsonb),
        coalesce(v_ans.is_flagged, false),
        v_is_correct,
        v_pts_awarded,
        v_q.points,
        case when v_pts_awarded is not null then now() else null end
      )
      on conflict (attempt_id, question_id)
      do update set
        is_correct = excluded.is_correct,
        points_awarded = excluded.points_awarded,
        max_points = excluded.max_points,
        graded_at = excluded.graded_at;
    end loop;
  end if;

  if v_q_count = 0 then
    v_has_manual := true;
    v_max_score := coalesce(nullif(v_attempt.max_score, 0), 10);
  end if;

  v_final_status := case
    when v_has_manual then p_submission_mode
    else 'graded'
  end;

  update public.exam_attempts
  set
    status = v_final_status::public.attempt_status,
    submitted_at = now(),
    graded_at = case when v_has_manual then null else now() end,
    auto_score = v_auto_score,
    manual_score = 0,
    total_score = v_auto_score,
    max_score = v_max_score,
    student_note = coalesce(p_student_note, student_note)
  where id = v_attempt.id;

  insert into public.assignment_student_status (
    school_id, assignment_id, student_id, status, best_score, latest_attempt_id, last_activity_at
  ) values (
    v_attempt.school_id,
    v_attempt.assignment_id,
    v_uid,
    case when v_final_status = 'graded' then 'graded' else 'submitted' end,
    case when v_final_status = 'graded' then v_auto_score else null end,
    v_attempt.id,
    now()
  )
  on conflict (assignment_id, student_id)
  do update set
    status = excluded.status,
    best_score = case
      when excluded.best_score is null then public.assignment_student_status.best_score
      when public.assignment_student_status.best_score is null then excluded.best_score
      else greatest(public.assignment_student_status.best_score, excluded.best_score)
    end,
    latest_attempt_id = excluded.latest_attempt_id,
    last_activity_at = excluded.last_activity_at;

  if v_assign.teacher_id is not null then
    select code into v_class_slug from public.classes where id = v_assign.class_id;
    insert into public.notifications (
      school_id, actor_id, type, title, body, link
    ) values (
      v_attempt.school_id,
      v_uid,
      'submission_received',
      'Học sinh đã nộp bài: ' || coalesce(v_assign.title, 'Bài tập'),
      case
        when v_has_manual then 'Bài nộp cần giáo viên kiểm tra hoặc chấm điểm.'
        else 'Hệ thống đã tự động chấm điểm ' || v_auto_score || '/' || v_max_score || '.'
      end,
      case
        when v_class_slug is not null or v_assign.class_id is not null then
          '/teacher/classes/' || coalesce(v_class_slug, v_assign.class_id::text) || '/assignments/' || v_assign.id
        else '/teacher/grading/' || v_attempt.id
      end
    )
    returning id into v_notif_id;

    if v_notif_id is not null then
      insert into public.user_notifications (school_id, notification_id, user_id)
      values (v_attempt.school_id, v_notif_id, v_assign.teacher_id);
    end if;
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'already_submitted', false,
    'status', v_final_status,
    'total_score', v_auto_score,
    'max_score', v_max_score
  );
end;
$function$;
