-- =============================================================================
-- Migration 0015: Exam Monitoring, Anti-Cheating Event Logs & Assignment Settings
-- =============================================================================

-- 1. Extend assignments for password protection, permissions, scoring method, extensions, and monitoring
alter table public.assignments
  add column if not exists password_hash text,
  add column if not exists password_enabled boolean not null default false,
  add column if not exists prevent_answer_review boolean not null default false,
  add column if not exists student_result_permission text not null default 'score_only'
    check (student_result_permission in ('none', 'score_only', 'score_and_answers', 'score_answers_and_explanations')),
  add column if not exists result_release_mode text not null default 'immediate'
    check (result_release_mode in ('immediate', 'after_teacher_release', 'scheduled')),
  add column if not exists result_release_at timestamptz,
  add column if not exists scoring_method text not null default 'highest'
    check (scoring_method in ('highest', 'latest', 'first', 'average')),
  add column if not exists audience_type text not null default 'all_class'
    check (audience_type in ('all_class', 'selected_groups')),
  add column if not exists fullscreen_monitoring boolean not null default false,
  add column if not exists monitoring_throttle_seconds integer not null default 30,
  add column if not exists solution_video_url text;

-- Expand assignment_files file_role to allow listening audio files
alter table public.assignment_files
  drop constraint if exists assignment_files_file_role_check;

alter table public.assignment_files
  add constraint assignment_files_file_role_check
  check (
    file_role in (
      'original_document',
      'supporting_attachment',
      'solution_file',
      'listening_audio',
      'answer_key',
      'attachment',
      'import_source'
    )
  );

-- Extend assignment_drafts for Step 2 Extensions ("Mở rộng") persistence
alter table public.assignment_drafts
  add column if not exists extensions_json jsonb not null default '{}'::jsonb;

-- 2. Study Groups within a class ("Phòng dành cho": selected study groups)
create table if not exists public.class_study_groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  name text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_class_study_groups_class
  on public.class_study_groups(class_id, name);

drop trigger if exists set_class_study_groups_updated_at on public.class_study_groups;
create trigger set_class_study_groups_updated_at
  before update on public.class_study_groups
  for each row execute function public.set_updated_at();

create table if not exists public.class_study_group_members (
  group_id uuid not null references public.class_study_groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, student_id)
);

alter table public.class_study_groups enable row level security;
alter table public.class_study_group_members enable row level security;

drop policy if exists "Teachers manage study groups in class" on public.class_study_groups;
create policy "Teachers manage study groups in class"
  on public.class_study_groups for all
  using (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  );

drop policy if exists "Students read study groups in own class" on public.class_study_groups;
create policy "Students read study groups in own class"
  on public.class_study_groups for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.class_members cm
      where cm.class_id = class_study_groups.class_id
        and cm.student_id = (select auth.uid())
        and cm.status = 'active'
    )
  );

drop policy if exists "Teachers manage study group members" on public.class_study_group_members;
create policy "Teachers manage study group members"
  on public.class_study_group_members for all
  using (
    exists (
      select 1 from public.class_study_groups g
      where g.id = class_study_group_members.group_id
        and g.school_id = public.current_user_school_id()
        and (public.is_school_admin() or public.is_teacher_of_class(g.class_id))
    )
  )
  with check (
    exists (
      select 1 from public.class_study_groups g
      where g.id = class_study_group_members.group_id
        and g.school_id = public.current_user_school_id()
        and (public.is_school_admin() or public.is_teacher_of_class(g.class_id))
    )
  );

drop policy if exists "Students read own study group membership" on public.class_study_group_members;
create policy "Students read own study group membership"
  on public.class_study_group_members for select
  using (student_id = (select auth.uid()));

-- Support target_type = 'group' on assignment_targets
alter table public.assignment_targets
  add column if not exists group_id uuid references public.class_study_groups(id) on delete cascade;

alter table public.assignment_targets
  drop constraint if exists assignment_targets_target_type_check;
alter table public.assignment_targets
  add constraint assignment_targets_target_type_check
  check (target_type in ('class', 'student', 'group'));

alter table public.assignment_targets
  drop constraint if exists assignment_targets_exclusive;
alter table public.assignment_targets
  add constraint assignment_targets_exclusive
  check (
    (target_type = 'class' and class_id is not null and student_id is null and group_id is null)
    or (target_type = 'student' and student_id is not null and class_id is null and group_id is null)
    or (target_type = 'group' and group_id is not null and class_id is null and student_id is null)
  );

create or replace function public.can_student_access_assignment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from public.assignments a
    join public.class_members cm
      on cm.class_id = a.class_id
     and cm.school_id = a.school_id
     and cm.student_id = auth.uid()
     and cm.status = 'active'
    where a.id = p_assignment_id
      and a.school_id = public.current_user_school_id()
      and a.status in ('published', 'closed')
      and (
        not exists (
          select 1 from public.assignment_targets at_any
          where at_any.assignment_id = a.id
        )
        or exists (
          select 1 from public.assignment_targets at_cls
          where at_cls.assignment_id = a.id
            and at_cls.target_type = 'class'
            and at_cls.class_id = a.class_id
        )
        or exists (
          select 1 from public.assignment_targets at_stu
          where at_stu.assignment_id = a.id
            and at_stu.target_type = 'student'
            and at_stu.student_id = auth.uid()
        )
        or exists (
          select 1 from public.assignment_targets at_grp
          join public.class_study_group_members gm on gm.group_id = at_grp.group_id
          where at_grp.assignment_id = a.id
            and at_grp.target_type = 'group'
            and gm.student_id = auth.uid()
        )
      )
  );
$function$;

-- 3. Extend exam_attempts for persisted option ordering & real-time monitoring counters
alter table public.exam_attempts
  add column if not exists option_order_map jsonb not null default '{}'::jsonb,
  add column if not exists focus_loss_count integer not null default 0,
  add column if not exists fullscreen_exit_count integer not null default 0,
  add column if not exists last_heartbeat_at timestamptz,
  add column if not exists last_monitoring_event_at timestamptz,
  add column if not exists last_monitoring_event_type text;

-- 4. Monitoring Events Table (immutable history; students cannot update/delete)
create table if not exists public.exam_monitoring_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'ATTEMPT_STARTED',
      'TAB_HIDDEN',
      'TAB_VISIBLE',
      'WINDOW_BLUR',
      'WINDOW_FOCUS',
      'FULLSCREEN_EXIT',
      'FULLSCREEN_ENTER',
      'RECONNECTED',
      'ATTEMPT_SUBMITTED'
    )
  ),
  sequence_number integer not null default 1,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  duration_ms integer,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_monitoring_events_attempt_seq
  on public.exam_monitoring_events(attempt_id, sequence_number);
create index if not exists idx_monitoring_events_assignment_time
  on public.exam_monitoring_events(assignment_id, received_at desc);

alter table public.exam_monitoring_events enable row level security;

drop policy if exists "Teachers and admins view class monitoring events" on public.exam_monitoring_events;
create policy "Teachers and admins view class monitoring events"
  on public.exam_monitoring_events for select
  using (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  );

drop policy if exists "Students insert own in-progress monitoring events" on public.exam_monitoring_events;
create policy "Students insert own in-progress monitoring events"
  on public.exam_monitoring_events for insert
  with check (
    school_id = public.current_user_school_id()
    and student_id = (select auth.uid())
    and exists (
      select 1 from public.exam_attempts ea
      where ea.id = exam_monitoring_events.attempt_id
        and ea.student_id = (select auth.uid())
        and ea.status = 'in_progress'::public.attempt_status
    )
  );

-- 5. SECURITY HARDENING: Block teachers from reading in-progress student_answers via RLS
drop policy if exists "Students view own answers; teachers view answers on their assig" on public.student_answers;
drop policy if exists "Students view own answers; teachers view answers on their assignments" on public.student_answers;
create policy "Students view own answers; teachers view submitted answers"
  on public.student_answers for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1
      from public.exam_attempts ea
      left join public.assignments a on a.id = ea.assignment_id
      where ea.id = student_answers.attempt_id
        and (
          ea.student_id = (select auth.uid())
          or (
            ea.status <> 'in_progress'::public.attempt_status
            and (a.teacher_id = (select auth.uid()) or public.is_school_admin())
          )
        )
    )
  );

-- Tighten storage read on assignment-files so unreleased solution_files are hidden from students
drop policy if exists "Class students read assignment files in school folder" on storage.objects;
create policy "Class students read assignment files in school folder"
  on storage.objects for select
  using (
    bucket_id = 'assignment-files'
    and (storage.foldername(name))[1] = (public.current_user_school_id())::text
    and exists (
      select 1
      from public.assignment_files af
      join public.assignments a on a.id = af.assignment_id
      where af.storage_path = objects.name
        and public.can_student_access_assignment(af.assignment_id)
        and (
          af.file_role in ('original_document', 'supporting_attachment', 'attachment', 'listening_audio')
          or (
            af.file_role = 'solution_file'
            and a.solution_visible_to_students = true
            and (
              a.results_released = true
              or (a.due_at is not null and a.due_at <= now())
              or exists (
                select 1 from public.exam_attempts ea
                where ea.assignment_id = a.id
                  and ea.student_id = auth.uid()
                  and ea.status <> 'in_progress'::public.attempt_status
              )
            )
          )
        )
    )
  );

-- 6. Enable Realtime publication on monitoring tables
do $$
begin
  alter publication supabase_realtime add table public.assignment_student_status;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.exam_attempts;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.exam_monitoring_events;
exception when duplicate_object then null;
end $$;

-- 7. Upgrade RPC: get_assignment_question_meta_for_start (includes reading_group_id + option_ids for randomization)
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
      jsonb_build_object(
        'id', q.id,
        'points', q.points,
        'reading_group_id', q.reading_group_id,
        'option_ids', coalesce((
          select jsonb_agg(o.id order by o.order_index asc)
          from public.question_options o
          where o.question_id = q.id
        ), '[]'::jsonb)
      )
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

-- 8. Upgrade RPC: get_attempt_questions_sanitized (respects persisted option_order_map when shuffling options)
create or replace function public.get_attempt_questions_sanitized(p_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_attempt record;
  v_result jsonb;
begin
  select ea.*, a.shuffle_options
  into v_attempt
  from public.exam_attempts ea
  join public.assignments a on a.id = ea.assignment_id
  where ea.id = p_attempt_id
    and ea.student_id = auth.uid()
    and ea.school_id = public.current_user_school_id();

  if not found then
    raise exception 'Attempt not found or access denied';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'question_type', q.question_type,
      'order_index', q.order_index,
      'prompt_json', q.prompt_json,
      'prompt_text', q.prompt_text,
      'points', q.points,
      'difficulty', q.difficulty,
      'reading_group_id', q.reading_group_id,
      'reading_group', case when rg.id is not null then jsonb_build_object(
        'id', rg.id,
        'title', rg.title,
        'instructions', rg.instructions,
        'passage_content', rg.passage_content,
        'passage_text', rg.passage_text,
        'passage_media', rg.passage_media,
        'passage_type', rg.passage_type,
        'order_index', rg.order_index
      ) else null end,
      'metadata', q.metadata,
      'media', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', m.id,
            'media_type', m.media_type,
            'storage_bucket', m.storage_bucket,
            'storage_path', m.storage_path,
            'file_name', m.file_name,
            'caption', m.caption
          ) order by m.order_index
        )
        from public.question_media m
        where m.question_id = q.id
      ), '[]'::jsonb),
      'options', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', o.id,
            'label', o.label,
            'content_json', o.content_json,
            'content_text', o.content_text,
            'match_target', case when q.question_type = 'matching' then o.match_target else null end,
            'order_index', o.order_index
          ) order by coalesce(
            (select (ord.pos)::int from jsonb_array_elements_text(v_attempt.option_order_map->(q.id::text)) with ordinality as ord(val, pos) where ord.val = o.id::text limit 1),
            o.order_index
          )
        )
        from public.question_options o
        where o.question_id = q.id
      ), '[]'::jsonb)
    ) order by coalesce(array_position(v_attempt.question_order, q.id), q.order_index)
  ), '[]'::jsonb)
  into v_result
  from public.questions q
  left join public.reading_groups rg on rg.id = q.reading_group_id
  where q.exam_version_id = v_attempt.exam_version_id;

  return v_result;
end;
$function$;

-- 9. RPC: record_my_monitoring_event (atomic sequence number, attempt counters & throttled notification)
create or replace function public.record_my_monitoring_event(
  p_attempt_id uuid,
  p_event_type text,
  p_occurred_at timestamptz default now(),
  p_duration_ms integer default null,
  p_metadata jsonb default '{}'::jsonb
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
  v_stu_name text;
  v_seq integer;
  v_is_focus_loss boolean;
  v_is_fs_exit boolean;
  v_should_notify boolean := false;
  v_recent_notif integer := 0;
  v_notif_id uuid;
  v_class_slug text;
  v_throttle_sec integer := 30;
  v_event_time_str text;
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

  if v_attempt.status <> 'in_progress'::public.attempt_status and p_event_type <> 'ATTEMPT_SUBMITTED' then
    return jsonb_build_object('recorded', false, 'reason', 'attempt_not_in_progress');
  end if;

  select id, class_id, teacher_id, title, monitoring_throttle_seconds, fullscreen_monitoring
  into v_assign
  from public.assignments
  where id = v_attempt.assignment_id;

  select coalesce(max(sequence_number), 0) + 1 into v_seq
  from public.exam_monitoring_events
  where attempt_id = v_attempt.id;

  insert into public.exam_monitoring_events (
    school_id, class_id, assignment_id, attempt_id, student_id,
    event_type, sequence_number, occurred_at, received_at, duration_ms, metadata
  ) values (
    v_attempt.school_id,
    v_assign.class_id,
    v_attempt.assignment_id,
    v_attempt.id,
    v_uid,
    p_event_type,
    v_seq,
    coalesce(p_occurred_at, now()),
    now(),
    p_duration_ms,
    coalesce(p_metadata, '{}'::jsonb)
  );

  v_is_focus_loss := p_event_type in ('TAB_HIDDEN', 'WINDOW_BLUR');
  v_is_fs_exit := p_event_type = 'FULLSCREEN_EXIT';

  update public.exam_attempts
  set
    focus_loss_count = focus_loss_count + case when v_is_focus_loss then 1 else 0 end,
    fullscreen_exit_count = fullscreen_exit_count + case when v_is_fs_exit then 1 else 0 end,
    last_heartbeat_at = now(),
    last_monitoring_event_at = case
      when p_event_type in ('TAB_HIDDEN', 'TAB_VISIBLE', 'WINDOW_BLUR', 'WINDOW_FOCUS', 'FULLSCREEN_EXIT', 'FULLSCREEN_ENTER', 'RECONNECTED')
      then now()
      else last_monitoring_event_at
    end,
    last_monitoring_event_type = case
      when p_event_type in ('TAB_HIDDEN', 'TAB_VISIBLE', 'WINDOW_BLUR', 'WINDOW_FOCUS', 'FULLSCREEN_EXIT', 'FULLSCREEN_ENTER', 'RECONNECTED')
      then p_event_type
      else last_monitoring_event_type
    end
  where id = v_attempt.id;

  -- Throttled teacher notification for focus loss or fullscreen exit
  if (v_is_focus_loss or v_is_fs_exit) and v_assign.teacher_id is not null then
    v_throttle_sec := coalesce(v_assign.monitoring_throttle_seconds, 30);
    select count(*)::integer into v_recent_notif
    from public.notifications n
    where n.actor_id = v_uid
      and n.type = 'exam_monitoring_alert'
      and n.created_at > now() - make_interval(secs => greatest(0, v_throttle_sec))
      and n.link like ('%' || v_assign.id::text || '%');

    if v_recent_notif = 0 then
      v_should_notify := true;
      select full_name into v_stu_name from public.profiles where id = v_uid;
      select code into v_class_slug from public.classes where id = v_assign.class_id;
      v_event_time_str := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI:SS');

      insert into public.notifications (
        school_id, actor_id, type, title, body, link
      ) values (
        v_attempt.school_id,
        v_uid,
        'exam_monitoring_alert',
        coalesce(v_stu_name, 'Học sinh') || case
          when v_is_fs_exit then ' vừa thoát chế độ toàn màn hình lúc ' || v_event_time_str
          else ' vừa rời khỏi màn hình làm bài lúc ' || v_event_time_str
        end,
        'Bài tập: ' || coalesce(v_assign.title, ''),
        '/teacher/classes/' || coalesce(v_class_slug, v_assign.class_id::text) || '/assignments/' || v_assign.id::text || '/monitor'
      )
      returning id into v_notif_id;

      if v_notif_id is not null then
        insert into public.user_notifications (school_id, notification_id, user_id)
        values (v_attempt.school_id, v_notif_id, v_assign.teacher_id);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'recorded', true,
    'sequence_number', v_seq,
    'notified', v_should_notify
  );
end;
$function$;

-- 10. Official Score Computation Helper honoring assignment scoring_method ('highest', 'latest', 'first', 'average')
create or replace function public.compute_official_assignment_score(
  p_assignment_id uuid,
  p_student_id uuid
)
returns numeric
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_method text;
  v_score numeric;
begin
  select coalesce(scoring_method, 'highest') into v_method
  from public.assignments
  where id = p_assignment_id;

  if v_method = 'latest' then
    select total_score into v_score
    from public.exam_attempts
    where assignment_id = p_assignment_id
      and student_id = p_student_id
      and status <> 'in_progress'::public.attempt_status
    order by attempt_number desc
    limit 1;
  elsif v_method = 'first' then
    select total_score into v_score
    from public.exam_attempts
    where assignment_id = p_assignment_id
      and student_id = p_student_id
      and status <> 'in_progress'::public.attempt_status
    order by attempt_number asc
    limit 1;
  elsif v_method = 'average' then
    select round(avg(total_score)::numeric, 2) into v_score
    from public.exam_attempts
    where assignment_id = p_assignment_id
      and student_id = p_student_id
      and status <> 'in_progress'::public.attempt_status;
  else
    select max(total_score) into v_score
    from public.exam_attempts
    where assignment_id = p_assignment_id
      and student_id = p_student_id
      and status <> 'in_progress'::public.attempt_status;
  end if;

  return v_score;
end;
$function$;
