CREATE OR REPLACE FUNCTION public.completed_exam_review(p_attempt_id uuid, p_teacher boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 e public.exam_attempts%rowtype;
 a public.assignments%rowtype;
 released boolean;
 review boolean;
 keys_ok boolean;
 chosen_ok boolean;
 status_ok boolean;
 explain_ok boolean;
 questions_json jsonb := '[]';
 events_json jsonb := '[]';
begin
 select * into e from public.exam_attempts where id=p_attempt_id and school_id=public.current_user_school_id() and status='graded';
 if not found or auth.uid() is null then return null; end if;
 select * into a from public.assignments where id=e.assignment_id and school_id=e.school_id;
 if not found then return null; end if;
 if p_teacher is true then
   if not coalesce(public.is_school_admin() or (public.is_teacher() and (public.is_teacher_of_class(a.class_id) or (a.class_id is null and a.teacher_id=auth.uid()))),false) then return null; end if;
 elsif e.student_id is distinct from auth.uid() or not coalesce(public.can_student_access_assignment(a.id),false) then return null;
 end if;
 if not exists(select 1 from public.questions where exam_version_id=e.exam_version_id and school_id=e.school_id)
   or exists(select 1 from public.questions where exam_version_id=e.exam_version_id and question_type in ('essay','file_upload','short_answer')) then return jsonb_build_object('objective',false); end if;
 released := coalesce(a.results_released or case coalesce(a.result_release_mode::text,a.result_visibility::text)
   when 'immediate' then true when 'immediate_score_only' then true when 'immediate_with_answers' then true
   when 'scheduled' then a.result_release_at<=now()
   when 'after_deadline' then a.due_at<=now() when 'after_deadline_score_only' then a.due_at<=now() when 'after_deadline_with_answers' then a.due_at<=now()
   else false end,false) and coalesce(a.student_result_permission::text,'') <> 'none';
 review := released and not a.prevent_answer_review and coalesce(a.student_result_permission::text in ('score_and_answers','score_answers_and_explanations'), a.results_released or a.result_visibility::text in ('immediate_with_answers','after_deadline_with_answers'),false);
 if p_teacher or (released and (a.review_permissions->>'history') is distinct from 'false') then
   select coalesce(jsonb_agg(jsonb_build_object('event_type',event_type,'occurred_at',occurred_at,'duration_ms',duration_ms,'submission_mode',metadata->>'submission_mode') order by sequence_number),'[]') into events_json from public.exam_monitoring_events
   where attempt_id=e.id and student_id=e.student_id and assignment_id=a.id and school_id=e.school_id;
 end if;
 if p_teacher or (review and (a.review_permissions->>'questions') is distinct from 'false') then
   keys_ok := p_teacher or (a.review_permissions->>'keys') is distinct from 'false';
   chosen_ok := p_teacher or (a.review_permissions->>'chosen') is distinct from 'false';
   status_ok := p_teacher or (keys_ok and (a.review_permissions->>'status') is distinct from 'false');
   explain_ok := p_teacher or (coalesce(a.student_result_permission::text='score_answers_and_explanations',true) and (a.review_permissions->>'explanation') is distinct from 'false');
   select coalesce(jsonb_agg(jsonb_build_object(
     'id',q.id,'question_type',q.question_type,'prompt_json',q.prompt_json,'prompt_text',q.prompt_text,'points',q.points,
     'explanation_json',case when explain_ok then q.explanation_json end,'video',case when explain_ok then q.metadata->>'solutionVideoUrl' end,
     'answer_key',case when keys_ok then jsonb_build_object('accepted_answers',q.answer_key->'accepted_answers','boolean_value',q.answer_key->'boolean_value') end,
     'reading_groups',case when g.id is not null then jsonb_build_object('id',g.id,'title',g.title,'instructions',g.instructions,'passage_text',g.passage_text,'passage_content',g.passage_content) end,
     'question_options',(select jsonb_agg(jsonb_build_object('id',o.id,'order_index',o.order_index,'content_json',o.content_json,'content_text',o.content_text,
       'is_correct',case when keys_ok then coalesce((select o.id::text=any(r.correct_ids) from public.key_revisions r where r.assignment_id=a.id and r.question_id=q.id order by r.id desc limit 1),o.is_correct) end)
       order by o.order_index) from public.question_options o where o.question_id=q.id),
     'answer_data',case when chosen_ok then s.answer_data end,
     'answered',case when status_ok then coalesce(s.answer_data,'{}') <> '{}'::jsonb end,
     'is_correct',case when status_ok then s.is_correct end,
     'earned_exact',case when status_ok then s.earned_exact end,'points_awarded',case when status_ok then s.points_awarded end,
     'maximum_exact',s.maximum_exact,'max_points',s.max_points
   ) order by q.order_index),'[]') into questions_json
   from public.questions q left join public.reading_groups g on g.id=q.reading_group_id and g.school_id=e.school_id
   left join public.student_answers s on s.attempt_id=e.id and s.question_id=q.id
   where q.exam_version_id=e.exam_version_id and q.school_id=e.school_id;
 end if;
 return jsonb_build_object('objective',true,'questions',questions_json,'events',events_json);
end $function$
;
revoke all on function public.completed_exam_review(uuid,boolean) from public, anon;
grant execute on function public.completed_exam_review(uuid,boolean) to authenticated;
notify pgrst, 'reload schema';
