alter table public.assignments add column if not exists review_permissions jsonb not null default '{}';
-- Existing attempts stay untouched. Legacy decimals are used only when no fraction exists.
alter table public.exam_attempts add column if not exists earned_exact jsonb,
 add column if not exists maximum_exact jsonb, add column if not exists duration_seconds integer;
alter table public.student_answers add column if not exists earned_exact jsonb, add column if not exists maximum_exact jsonb;
alter table public.assignment_student_status add column if not exists official_exact jsonb, add column if not exists official_score numeric;
alter table public.exam_versions add column if not exists maximum_exact jsonb;

-- Keep new attempts bound to the assigned version, including direct PostgREST writes.
create function public.guard_attempt_version() returns trigger language plpgsql set search_path=public as $guard$
begin
 if current_user='authenticated' and new.student_id=auth.uid() then
   if new.status<>'in_progress' or new.total_score<>0 or new.auto_score<>0 or new.manual_score<>0 or new.earned_exact is not null then
     raise exception 'Only the grading function may finalize attempts';
   end if;
   if tg_op='INSERT' and not exists(select 1 from assignments a where a.id=new.assignment_id and a.exam_version_id is not distinct from new.exam_version_id) then
     raise exception 'Invalid version';
   end if;
   if tg_op='UPDATE' and (new.assignment_id,new.exam_version_id,new.question_order,new.option_order_map,new.started_at,new.expires_at,new.attempt_number)
       is distinct from (old.assignment_id,old.exam_version_id,old.question_order,old.option_order_map,old.started_at,old.expires_at,old.attempt_number) then
     raise exception 'Immutable attempt';
   end if;
 end if;
 return new;
end;
$guard$;
create trigger guard_attempt_version before insert or update on public.exam_attempts for each row execute function public.guard_attempt_version();

create function public.score_ratio(n numeric,d numeric) returns jsonb
language plpgsql immutable strict as $$
declare g numeric;
begin
 if d<=0 or n<0 or trunc(n)<>n or trunc(d)<>d then raise exception 'Invalid score'; end if;
 g:=gcd(n,d);
 return jsonb_build_object('numerator',div(n,g)::text,'denominator',div(d,g)::text);
end $$;
create function public.score_decimal(r jsonb) returns numeric language sql immutable strict as $$
 select (r->>'numerator')::numeric/(r->>'denominator')::numeric
$$;
create function public.score_legacy(x numeric) returns jsonb language sql immutable strict as $$
 select public.score_ratio(x*power(10::numeric,scale(x)),power(10::numeric,scale(x)))
$$;
create function public.score_add(a jsonb,b jsonb) returns jsonb language sql immutable strict as $$
 select public.score_ratio((a->>'numerator')::numeric*(b->>'denominator')::numeric+
 (b->>'numerator')::numeric*(a->>'denominator')::numeric,(a->>'denominator')::numeric*(b->>'denominator')::numeric)
$$;
create function public.official_fraction(aid uuid,sid uuid) returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare m text; r jsonb; s jsonb; k integer:=0;
begin
 select scoring_method into m from assignments where id=aid;
 for r in select coalesce(earned_exact,score_legacy(total_score)) from exam_attempts
 where assignment_id=aid and student_id=sid and status='graded' order by attempt_number loop
   k:=k+1;
   if s is null or m='latest' then s:=r;
   elsif m='average' then s:=score_add(s,r);
   elsif m='highest' and (r->>'numerator')::numeric*(s->>'denominator')::numeric >
      (s->>'numerator')::numeric*(r->>'denominator')::numeric then s:=r;
   end if;
 end loop;
 if m='average' and k>0 then return score_ratio((s->>'numerator')::numeric,(s->>'denominator')::numeric*k); end if;
 return s;
end $$;
create or replace function public.compute_official_assignment_score(p_assignment_id uuid,p_student_id uuid)
returns numeric language sql stable security invoker set search_path=public as $$
 select score_decimal(official_fraction(p_assignment_id,p_student_id))
$$;

-- Only the authenticated result page projects permitted fields after submission.
drop policy if exists "Students read reading groups for accessible versions" on public.reading_groups;
drop policy if exists "Students can view questions with keys only after answers are released" on public.questions;
drop policy if exists "Students can view question options with is_correct only after answers are released" on public.question_options;
create policy "Block direct completed answer reads" on public.student_answers as restrictive for select
using (not exists(select 1 from public.exam_attempts e where e.id=attempt_id and e.student_id=auth.uid() and e.status<>'in_progress'));

-- Serialize autosaves with submission and bind each response to the frozen version.
create function public.check_exam_save() returns trigger language plpgsql security definer set search_path=public as $$
declare e exam_attempts%rowtype;
begin
 select * into e from exam_attempts where id=new.attempt_id for update;
 if e.student_id=auth.uid() and current_setting('ehub.grading',true) is distinct from 'on' then
   if jsonb_typeof(new.answer_data)<>'object' or (new.answer_data ? 'selected_option_ids' and jsonb_typeof(new.answer_data->'selected_option_ids')<>'array') then raise exception 'Invalid answer format'; end if;
   if exists(
     select 1 from (
       select new.answer_data->>'selected_option_id' as opt
       union all select jsonb_array_elements_text(new.answer_data->'selected_option_ids')
     ) selected where opt is not null and not exists(select 1 from question_options where question_id=new.question_id and id::text=opt)
   ) then raise exception 'Invalid selection'; end if;
   if new.graded_at is not null or new.is_correct is not null or new.earned_exact is not null or new.maximum_exact is not null or new.points_awarded is not null then raise exception 'Server grades only'; end if;
   if e.status<>'in_progress' or clock_timestamp()>e.expires_at or
      exists(select 1 from assignments where id=e.assignment_id and not allow_late_submission and due_at<clock_timestamp()) or
      not exists(select 1 from questions where id=new.question_id and exam_version_id=e.exam_version_id) then
     raise exception 'Invalid or expired answer';
   end if;
 end if;
 return new;
end $$;
create trigger validate_exam_save before insert or update on public.student_answers for each row execute function public.check_exam_save();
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
    and ea.student_id = auth.uid() and ea.status='in_progress'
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
      'metadata', jsonb_strip_nulls(jsonb_build_object('blankReference', q.metadata->'blankReference')),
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



create aggregate public.score_sum(jsonb) (sfunc=public.score_add,stype=jsonb,initcond='{"numerator":"0","denominator":"1"}');
create table public.key_revisions (
 id bigint generated always as identity primary key,
 assignment_id uuid not null references public.assignments(id) on delete cascade,
 question_id uuid not null references public.questions(id),
 teacher_id uuid not null,
 changed_at timestamptz not null default now(),
 previous_ids text[] not null, correct_ids text[] not null, previous_results jsonb not null
);
alter table public.key_revisions enable row level security;
create policy "Owner reads corrections" on public.key_revisions for select using(teacher_id=auth.uid());

create function public.correct_exam_key(aid uuid,qid uuid,ids text[],expected integer default null)
returns integer language plpgsql security definer set search_path=public as $$
declare a assignments%rowtype; typ text; old_ids text[]; k integer; r record; ok boolean; earned jsonb; official jsonb; snapshot jsonb;
begin
 select * into a from assignments where id=aid and teacher_id=auth.uid() and school_id=current_user_school_id() for update;
 if not found then raise exception 'Access denied'; end if;
 select question_type::text into typ from questions where id=qid and exam_version_id=a.exam_version_id;
 if not found or typ not in ('single_choice','multiple_choice') or coalesce(cardinality(ids),0)=0
 or (typ='single_choice' and cardinality(ids)<>1)
 or cardinality(ids)<>(select count(*) from question_options where question_id=qid and id::text=any(ids)) then raise exception 'Invalid answer key'; end if;
 select array_agg(x order by x) into ids from unnest(ids) x;
 select correct_ids into old_ids from key_revisions where assignment_id=aid and question_id=qid order by id desc limit 1;
 if old_ids is null then select array_agg(id::text order by id::text) into old_ids from question_options where question_id=qid and is_correct; end if;
 select count(*),coalesce(jsonb_agg(jsonb_build_object('id',e.id,'earned',e.earned_exact,'total',e.total_score,'answer',to_jsonb(s))),'[]')
 into k,snapshot from exam_attempts e left join student_answers s on s.attempt_id=e.id and s.question_id=qid
 where e.assignment_id=aid and e.exam_version_id=a.exam_version_id and e.status='graded';
 if expected is null then return k; end if;
 if k<>expected then raise exception 'Số bài đã thay đổi, hãy xác nhận lại'; end if;
 if exists(select 1 from exam_attempts e left join student_answers s on s.attempt_id=e.id and s.question_id=qid
 where e.assignment_id=aid and e.exam_version_id=a.exam_version_id and e.status='graded'
 and (e.earned_exact is null or s.maximum_exact is null)) then raise exception 'Có bài cũ thiếu phân số, không thể tự động chấm lại'; end if;
 insert into key_revisions(assignment_id,question_id,teacher_id,previous_ids,correct_ids,previous_results)
 values(aid,qid,auth.uid(),coalesce(old_ids,'{}'),ids,snapshot);
 for r in select e.id,e.student_id,s.answer_data,s.maximum_exact from exam_attempts e join student_answers s on s.attempt_id=e.id and s.question_id=qid
 where e.assignment_id=aid and e.exam_version_id=a.exam_version_id and e.status='graded' order by e.student_id,e.id for update of e loop
   if typ='single_choice' then ok:=coalesce(r.answer_data->>'selected_option_id'=ids[1],false);
   else ok:=ids=array(select distinct x from jsonb_array_elements_text(r.answer_data->'selected_option_ids') x order by x); end if;
   earned:=case when ok then r.maximum_exact else score_ratio(0,1) end;
   update student_answers set earned_exact=earned,is_correct=ok,points_awarded=score_decimal(earned),graded_at=now() where attempt_id=r.id and question_id=qid;
   select score_sum(earned_exact) into earned from student_answers where attempt_id=r.id;
   update exam_attempts set earned_exact=earned,auto_score=score_decimal(earned),total_score=score_decimal(earned),graded_at=now() where id=r.id;
   official:=official_fraction(aid,r.student_id);
   update assignment_student_status set official_exact=official,official_score=score_decimal(official),
     best_score=(select max(total_score) from exam_attempts where assignment_id=aid and student_id=r.student_id and status='graded')
   where assignment_id=aid and student_id=r.student_id;
 end loop;
 return k;
end $$;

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
  v_sum jsonb:=score_ratio(0,1);
  v_max jsonb:=score_ratio(0,1);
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
    and school_id = public.current_user_school_id() for update;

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

  select *
  into v_assign
  from public.assignments
  where id = v_attempt.assignment_id and school_id=v_attempt.school_id for share;
  if not found or p_submission_mode is null or p_submission_mode not in ('submitted','auto_submitted') then raise exception 'Invalid submission'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_assign.id::text||v_uid::text,0));
  if v_assign.allow_late_submission then v_assign.due_at:=null; end if;
  if now() < least(v_attempt.expires_at,v_assign.due_at) and v_assign.is_timed and not v_assign.allow_early_submit then
    raise exception 'Early submission disabled';
  end if;
  if now() >= least(v_attempt.expires_at,v_assign.due_at) then p_submission_mode:='auto_submitted'; end if;

  if v_attempt.exam_version_id is not null and cardinality(v_attempt.question_order)>0 and (
     select array_agg(x order by x) from unnest(v_attempt.question_order) x
  ) is distinct from (select array_agg(id order by id) from questions where exam_version_id=v_attempt.exam_version_id) then
    raise exception 'Attempt version mismatch';
  end if;
  select count(*)::integer into v_files_count
  from public.submission_files
  where attempt_id = v_attempt.id;

  perform set_config('ehub.grading','on',true);
  v_has_manual := (v_assign.assignment_mode = 'original_document') or (v_assign.assignment_mode='mixed' and v_files_count>0);

  if v_attempt.exam_version_id is not null then
    for v_q in
      select id, question_type, points, answer_key, metadata
      from public.questions
      where exam_version_id = v_attempt.exam_version_id
        and school_id = v_attempt.school_id
      order by order_index asc
    loop
      v_q_count := v_q_count + 1;
      v_weight:=coalesce(v_q.metadata#>'{scoring,exactScore}',score_legacy(v_q.points));
      if v_weight is null or v_weight is distinct from score_ratio((v_weight->>'numerator')::numeric,(v_weight->>'denominator')::numeric) then raise exception 'Invalid weight'; end if;
      v_max:=score_add(v_max,v_weight);
      v_is_correct := null;
      v_pts_awarded := null;

      select * into v_ans
      from public.student_answers
      where attempt_id = v_attempt.id
        and question_id = v_q.id;

      if v_q.question_type in ('single_choice','multiple_choice','true_false') and
          not (v_q.question_type='true_false' and v_q.answer_key ? 'boolean_value') then
        select array_agg(id::text order by id::text) into v_correct_ids from question_options where question_id=v_q.id and is_correct;
        v_correct_ids:=coalesce((select correct_ids from key_revisions where assignment_id=v_assign.id and question_id=v_q.id order by id desc limit 1),v_correct_ids);
        if v_correct_ids is null or (v_q.question_type<>'multiple_choice' and cardinality(v_correct_ids)<>1) then raise exception 'Invalid key'; end if;
        if v_q.question_type='multiple_choice' then
          select array_agg(distinct val order by val) into v_selected_ids from jsonb_array_elements_text(coalesce(v_ans.answer_data->'selected_option_ids','[]')) val;
        else
          v_selected_ids:=array[v_ans.answer_data->>'selected_option_id'];
        end if;
        v_is_correct:=coalesce(v_selected_ids=v_correct_ids,false);
      elsif v_q.question_type='true_false' then
        v_is_correct:=coalesce(v_ans.answer_data->>'boolean_value'=v_q.answer_key->>'boolean_value',false);
      elsif v_q.question_type='ordering' then
        select coalesce(jsonb_agg(id order by order_index)=v_ans.answer_data->'ordered_option_ids',false) into v_is_correct from question_options where question_id=v_q.id;
      elsif v_q.question_type='matching' then
        select coalesce(bool_and(coalesce(v_ans.answer_data->'matching_pairs'->>(id::text)=match_target,false)),false) into v_is_correct from question_options where question_id=v_q.id;
      elsif v_q.question_type in ('fill_in_blank', 'short_answer') then
        v_text_ans := lower(btrim(coalesce(v_ans.answer_data->>'text_value', '')));
        select coalesce(array_agg(lower(btrim(val))), '{}')
        into v_accepted
        from jsonb_array_elements_text(coalesce(v_q.answer_key->'accepted_answers', '[]'::jsonb)) as val;

        if array_length(v_accepted, 1) > 0 then
          v_is_correct := (v_text_ans <> '' and v_text_ans = any(v_accepted));

        else
          v_has_manual := true;
        end if;

      else
        -- essay, file_upload, matching, ordering requiring manual or detailed review
        v_has_manual := true;
      end if;

      if v_is_correct then v_sum:=score_add(v_sum,v_weight); end if;
      v_pts_awarded:=case when v_is_correct then score_decimal(v_weight) when not v_is_correct then 0 end;
      insert into public.student_answers (
        maximum_exact,earned_exact,
        school_id, attempt_id, question_id, answer_data, is_flagged,
        is_correct, points_awarded, max_points, graded_at
      ) values (
        v_weight,case when v_is_correct then v_weight when not v_is_correct then score_ratio(0,1) end,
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
        maximum_exact=excluded.maximum_exact, earned_exact=excluded.earned_exact, is_correct = excluded.is_correct,
        points_awarded = excluded.points_awarded,
        max_points = excluded.max_points,
        graded_at = excluded.graded_at;
    end loop;
  end if;

  v_auto_score:=score_decimal(v_sum);
  v_max_score:=score_decimal(v_max);
  if exists(select 1 from exam_versions where id=v_attempt.exam_version_id and maximum_exact is not null and maximum_exact<>v_max) then raise exception 'Version score mismatch'; end if;
  if v_q_count=0 and v_assign.assignment_mode='interactive' then raise exception 'No questions for this version'; end if;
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
    duration_seconds=greatest(0,extract(epoch from least(now(),v_attempt.expires_at)-v_attempt.started_at)::integer),
    earned_exact=case when not v_has_manual then v_sum end,
    maximum_exact=case when v_q_count>0 then v_max end,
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

  v_official:=official_fraction(v_assign.id,v_uid);
  update assignment_student_status set official_exact=v_official,official_score=score_decimal(v_official),
    attempts_used=greatest(attempts_used,v_attempt.attempt_number)
    where assignment_id=v_assign.id and student_id=v_uid;
  insert into public.exam_monitoring_events(school_id,class_id,assignment_id,attempt_id,student_id,event_type,sequence_number,occurred_at,received_at,metadata)
  select v_attempt.school_id,v_assign.class_id,v_assign.id,v_attempt.id,v_uid,'ATTEMPT_SUBMITTED',coalesce(max(sequence_number),0)+1,now(),now(),jsonb_build_object('submission_mode',p_submission_mode)
  from public.exam_monitoring_events where attempt_id=v_attempt.id on conflict do nothing;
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
        else 'Hệ thống đã tự động chấm điểm ' || round(v_auto_score,2) || '/' || round(v_max_score,2) || '.'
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
