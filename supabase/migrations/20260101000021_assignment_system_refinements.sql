-- =============================================================================
-- Migration 0021: Assignment System Refinements & Security Hardening
-- =============================================================================

-- 1. Support distinguishing class lessons ("Bài giảng") vs materials ("Tài liệu")
alter table public.class_materials
  add column if not exists category text not null default 'material'
  check (category in ('lesson', 'material'));

create index if not exists idx_class_materials_class_category
  on public.class_materials(class_id, category, created_at desc);

-- 2. Persistent Class Assignment Folders (so empty/named folders work seamlessly)
create table if not exists public.class_assignment_folders (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_assignment_folders_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade
);

create unique index if not exists idx_class_assignment_folders_unique_name
  on public.class_assignment_folders(class_id, lower(btrim(name)));

create index if not exists idx_class_assignment_folders_lookup
  on public.class_assignment_folders(class_id, sort_order, name);

drop trigger if exists set_class_assignment_folders_updated_at on public.class_assignment_folders;
create trigger set_class_assignment_folders_updated_at
  before update on public.class_assignment_folders
  for each row execute function public.set_updated_at();

alter table public.class_assignment_folders enable row level security;

drop policy if exists "Teachers manage assignment folders in class" on public.class_assignment_folders;
create policy "Teachers manage assignment folders in class"
  on public.class_assignment_folders for all
  using (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  );

drop policy if exists "Students read assignment folders in class" on public.class_assignment_folders;
create policy "Students read assignment folders in class"
  on public.class_assignment_folders for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.class_members cm
      where cm.class_id = class_assignment_folders.class_id
        and cm.student_id = (select auth.uid())
        and cm.status = 'active'
    )
  );

-- Seed folders for any existing assignments.folder_name
insert into public.class_assignment_folders (school_id, class_id, name, created_by)
select distinct a.school_id, a.class_id, btrim(a.folder_name), a.teacher_id
from public.assignments a
where a.class_id is not null
  and a.folder_name is not null
  and btrim(a.folder_name) <> ''
on conflict (class_id, lower(btrim(name))) do nothing;

-- 3. Fix assignment_targets RLS to allow teachers to insert/manage target_type = 'group'
drop policy if exists "Teachers manage assignment targets for own assignments" on public.assignment_targets;
create policy "Teachers manage assignment targets for own assignments"
  on public.assignment_targets for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_targets.assignment_id
        and (a.teacher_id = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_targets.assignment_id
        and (a.teacher_id = auth.uid() or public.is_school_admin())
    )
    and (
      (target_type = 'class' and public.is_teacher_of_class(class_id))
      or (target_type = 'student' and (public.can_teacher_access_student(student_id) or public.is_school_admin()))
      or (
        target_type = 'group'
        and exists (
          select 1 from public.class_study_groups g
          where g.id = assignment_targets.group_id
            and g.school_id = public.current_user_school_id()
            and (public.is_school_admin() or public.is_teacher_of_class(g.class_id))
        )
      )
    )
  );

-- 4. Fix finalize_and_grade_my_attempt to support all interactive assignment_mode variants
create or replace function public.finalize_and_grade_my_attempt(
  p_attempt_id uuid,
  p_submission_mode text default 'submitted',
  p_student_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_sum jsonb := score_ratio(0, 1);
  v_max jsonb := score_ratio(0, 1);
  v_weight jsonb;
  v_official jsonb;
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
    and school_id = public.current_user_school_id()
  for update;

  if not found then
    raise exception 'Attempt not found or access denied';
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'already_submitted', true,
      'status', v_attempt.status
    );
  end if;

  select * into v_assign
  from public.assignments
  where id = v_attempt.assignment_id
    and school_id = v_attempt.school_id
  for share;

  if not found or p_submission_mode is null or p_submission_mode not in ('submitted', 'auto_submitted') then
    raise exception 'Invalid submission';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_assign.id::text || v_uid::text, 0));

  if v_assign.allow_late_submission then
    v_assign.due_at := null;
  end if;

  if now() < least(v_attempt.expires_at, v_assign.due_at) and v_assign.is_timed and not v_assign.allow_early_submit then
    raise exception 'Early submission disabled';
  end if;

  if now() >= least(v_attempt.expires_at, v_assign.due_at) then
    p_submission_mode := 'auto_submitted';
  end if;

  if v_attempt.exam_version_id is not null and cardinality(v_attempt.question_order) > 0 and (
     select array_agg(x order by x) from unnest(v_attempt.question_order) x
  ) is distinct from (
     select array_agg(id order by id) from public.questions where exam_version_id = v_attempt.exam_version_id
  ) then
    raise exception 'Attempt version mismatch';
  end if;

  select count(*)::integer into v_files_count
  from public.submission_files
  where attempt_id = v_attempt.id;

  perform set_config('ehub.grading', 'on', true);
  v_has_manual := (v_assign.assignment_mode = 'original_document')
    or (v_assign.assignment_mode = 'mixed' and v_files_count > 0);

  if v_attempt.exam_version_id is not null then
    for v_q in
      select id, question_type, points, answer_key, metadata
      from public.questions
      where exam_version_id = v_attempt.exam_version_id
        and school_id = v_attempt.school_id
      order by order_index asc
    loop
      v_q_count := v_q_count + 1;
      v_weight := coalesce(v_q.metadata #> '{scoring,exactScore}', score_legacy(v_q.points));
      if v_weight is null or v_weight is distinct from score_ratio((v_weight ->> 'numerator')::numeric, (v_weight ->> 'denominator')::numeric) then
        raise exception 'Invalid weight';
      end if;
      v_max := score_add(v_max, v_weight);
      v_is_correct := null;
      v_pts_awarded := null;

      select * into v_ans
      from public.student_answers
      where attempt_id = v_attempt.id
        and question_id = v_q.id;

      if v_q.question_type in ('single_choice', 'multiple_choice', 'true_false')
         and not (v_q.question_type = 'true_false' and v_q.answer_key ? 'boolean_value') then
        select array_agg(id::text order by id::text)
        into v_correct_ids
        from public.question_options
        where question_id = v_q.id and is_correct;

        v_correct_ids := coalesce(
          (select correct_ids from public.key_revisions where assignment_id = v_assign.id and question_id = v_q.id order by id desc limit 1),
          v_correct_ids
        );

        if v_correct_ids is null or (v_q.question_type <> 'multiple_choice' and cardinality(v_correct_ids) <> 1) then
          raise exception 'Invalid key';
        end if;

        if v_q.question_type = 'multiple_choice' then
          select array_agg(distinct val order by val)
          into v_selected_ids
          from jsonb_array_elements_text(coalesce(v_ans.answer_data -> 'selected_option_ids', '[]')) val;
        else
          v_selected_ids := array[v_ans.answer_data ->> 'selected_option_id'];
        end if;
        v_is_correct := coalesce(v_selected_ids = v_correct_ids, false);

      elsif v_q.question_type = 'true_false' then
        v_is_correct := coalesce(v_ans.answer_data ->> 'boolean_value' = v_q.answer_key ->> 'boolean_value', false);

      elsif v_q.question_type = 'ordering' then
        select coalesce(jsonb_agg(id order by order_index) = v_ans.answer_data -> 'ordered_option_ids', false)
        into v_is_correct
        from public.question_options
        where question_id = v_q.id;

      elsif v_q.question_type = 'matching' then
        select coalesce(bool_and(coalesce(v_ans.answer_data -> 'matching_pairs' ->> (id::text) = match_target, false)), false)
        into v_is_correct
        from public.question_options
        where question_id = v_q.id;

      elsif v_q.question_type in ('fill_in_blank', 'short_answer') then
        v_text_ans := lower(btrim(coalesce(v_ans.answer_data ->> 'text_value', '')));
        select coalesce(array_agg(lower(btrim(val))), '{}')
        into v_accepted
        from jsonb_array_elements_text(coalesce(v_q.answer_key -> 'accepted_answers', '[]'::jsonb)) as val;

        if array_length(v_accepted, 1) > 0 then
          v_is_correct := (v_text_ans <> '' and v_text_ans = any(v_accepted));
        else
          v_has_manual := true;
        end if;

      else
        v_has_manual := true;
      end if;

      if v_is_correct then
        v_sum := score_add(v_sum, v_weight);
      end if;
      v_pts_awarded := case when v_is_correct then score_decimal(v_weight) when not v_is_correct then 0 end;

      insert into public.student_answers (
        maximum_exact, earned_exact,
        school_id, attempt_id, question_id, answer_data, is_flagged,
        is_correct, points_awarded, max_points, graded_at
      ) values (
        v_weight,
        case when v_is_correct then v_weight when not v_is_correct then score_ratio(0, 1) end,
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
        maximum_exact = excluded.maximum_exact,
        earned_exact = excluded.earned_exact,
        is_correct = excluded.is_correct,
        points_awarded = excluded.points_awarded,
        max_points = excluded.max_points,
        graded_at = excluded.graded_at;
    end loop;
  end if;

  v_auto_score := score_decimal(v_sum);
  v_max_score := score_decimal(v_max);

  if exists (
    select 1 from public.exam_versions
    where id = v_attempt.exam_version_id and maximum_exact is not null and maximum_exact <> v_max
  ) then
    raise exception 'Version score mismatch';
  end if;

  if v_q_count = 0 and v_assign.assignment_mode in ('interactive', 'interactive_import', 'interactive_manual') then
    raise exception 'No questions for this version';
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
    duration_seconds = greatest(0, extract(epoch from least(now(), v_attempt.expires_at) - v_attempt.started_at)::integer),
    earned_exact = case when not v_has_manual then v_sum end,
    maximum_exact = case when v_q_count > 0 then v_max end,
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

  v_official := official_fraction(v_assign.id, v_uid);
  update public.assignment_student_status
  set
    official_exact = v_official,
    official_score = score_decimal(v_official),
    attempts_used = greatest(attempts_used, v_attempt.attempt_number)
  where assignment_id = v_assign.id and student_id = v_uid;

  insert into public.exam_monitoring_events (
    school_id, class_id, assignment_id, attempt_id, student_id,
    event_type, sequence_number, occurred_at, received_at, metadata
  )
  select
    v_attempt.school_id, v_assign.class_id, v_assign.id, v_attempt.id, v_uid,
    'ATTEMPT_SUBMITTED', coalesce(max(sequence_number), 0) + 1, now(), now(),
    jsonb_build_object('submission_mode', p_submission_mode)
  from public.exam_monitoring_events
  where attempt_id = v_attempt.id
  on conflict do nothing;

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
        else 'Hệ thống đã tự động chấm điểm ' || round(v_auto_score, 2) || '/' || round(v_max_score, 2) || '.'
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
    'status', v_final_status
  );
end;
$function$;

-- 5. Lock search_path on rational scoring functions and revoke anon/public EXECUTE on sensitive RPCs
alter function public.score_ratio(numeric, numeric) set search_path = 'public';
alter function public.score_decimal(jsonb) set search_path = 'public';
alter function public.score_legacy(numeric) set search_path = 'public';
alter function public.score_add(jsonb, jsonb) set search_path = 'public';

create or replace function public.get_student_assignment_overview_meta(p_assignment_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_assign record;
  v_exam record;
  v_teacher_name text;
  v_subject_name text;
  v_q_count integer := 0;
  v_q_sum numeric := 0;
  v_max_exact jsonb;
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

    select maximum_exact into v_max_exact
    from public.exam_versions
    where id = v_assign.exam_version_id;
  end if;

  return jsonb_build_object(
    'teacher_name', coalesce(v_teacher_name, 'Giáo viên'),
    'subject_name', v_subject_name,
    'exam_title', coalesce(v_exam.title, v_assign.title),
    'exam_description', coalesce(v_assign.description, v_exam.description),
    'exam_instructions', coalesce(v_assign.instructions, v_exam.instructions),
    'question_count', v_q_count,
    'total_points', case when v_q_count > 0 then v_q_sum else coalesce(v_exam.total_points, 0) end,
    'maximum_exact', v_max_exact
  );
end;
$function$;

revoke execute on function public.check_exam_save() from public, anon, authenticated;
revoke execute on function public.correct_exam_key(uuid, uuid, text[], integer) from public, anon;
grant execute on function public.correct_exam_key(uuid, uuid, text[], integer) to authenticated;
revoke execute on function public.finalize_and_grade_my_attempt(uuid, text, text) from public, anon;
grant execute on function public.finalize_and_grade_my_attempt(uuid, text, text) to authenticated;
revoke execute on function public.get_assignment_question_meta_for_start(uuid) from public, anon;
grant execute on function public.get_assignment_question_meta_for_start(uuid) to authenticated;
revoke execute on function public.get_student_assignment_overview_meta(uuid) from public, anon;
grant execute on function public.get_student_assignment_overview_meta(uuid) to authenticated;
revoke execute on function public.record_my_monitoring_event(uuid, text, timestamptz, integer, jsonb) from public, anon;
grant execute on function public.record_my_monitoring_event(uuid, text, timestamptz, integer, jsonb) to authenticated;
revoke execute on function public.upsert_my_assignment_progress(uuid, text, integer, uuid) from public, anon;
grant execute on function public.upsert_my_assignment_progress(uuid, text, integer, uuid) to authenticated;
