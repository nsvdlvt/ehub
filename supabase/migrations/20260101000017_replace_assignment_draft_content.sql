-- Replace the draft content and its extraction metadata in one transaction under existing RLS.
create function public.replace_assignment_draft_content(
  p_draft_id uuid,
  p_school_id uuid,
  p_reading_groups jsonb,
  p_questions jsonb,
  p_options jsonb,
  p_answer_keys jsonb,
  p_extraction jsonb,
  p_expected_updated_at timestamptz
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.assignment_drafts%rowtype;
begin
  select * into v_draft from public.assignment_drafts
  where id = p_draft_id and school_id = p_school_id and status = 'draft'
  for update;

  if not found or v_draft.teacher_id <> auth.uid() or not public.is_teacher_of_class(v_draft.class_id) then
    raise exception 'Không có quyền sửa bản nháp này';
  end if;
  if p_expected_updated_at is not null and v_draft.updated_at <> p_expected_updated_at then
    raise exception 'Bản nháp đã thay đổi. Hãy tải lại trước khi tách đề';
  end if;

  if exists (
    select 1 from jsonb_populate_recordset(null::public.questions, p_questions) q
    where q.reading_group_id is not null and not exists (
      select 1 from jsonb_populate_recordset(null::public.reading_groups, p_reading_groups) rg
      where rg.id = q.reading_group_id
    )
  ) or exists (
    select 1 from jsonb_populate_recordset(null::public.question_options, p_options) o
    where not exists (
      select 1 from jsonb_populate_recordset(null::public.questions, p_questions) q where q.id = o.question_id
    )
  ) or exists (
    select 1 from jsonb_populate_recordset(null::public.question_answer_keys, p_answer_keys) k
    where not exists (
      select 1 from jsonb_populate_recordset(null::public.questions, p_questions) q where q.id = k.question_id
    ) or exists (
      select 1 from unnest(k.correct_option_ids) as answer(option_id)
      where not exists (
        select 1 from jsonb_populate_recordset(null::public.question_options, p_options) o
        where o.id = answer.option_id and o.question_id = k.question_id
      )
    )
  ) then
    raise exception 'Liên kết câu hỏi, bài đọc hoặc đáp án không hợp lệ';
  end if;

  delete from public.questions where draft_id = p_draft_id and school_id = p_school_id;
  delete from public.reading_groups where draft_id = p_draft_id and school_id = p_school_id;

  insert into public.reading_groups (
    id, school_id, draft_id, title, instructions, passage_content, passage_text,
    passage_media, passage_type, order_index, source_page
  )
  select id, p_school_id, p_draft_id, title, instructions, passage_content, passage_text,
    passage_media, passage_type, order_index, source_page
  from jsonb_populate_recordset(null::public.reading_groups, p_reading_groups);

  insert into public.questions (
    id, school_id, draft_id, reading_group_id, question_type, order_index,
    prompt_json, prompt_text, answer_key, explanation_json, explanation_media,
    explanation_source, explanation_confidence, teacher_notes, points, difficulty,
    tags, metadata, source_file, source_page, raw_ocr_text, extraction_status, extraction_confidence
  )
  select id, p_school_id, p_draft_id, reading_group_id, question_type, order_index,
    prompt_json, prompt_text, answer_key, explanation_json, explanation_media,
    explanation_source, explanation_confidence, teacher_notes, points, difficulty,
    tags, metadata, source_file, source_page, raw_ocr_text, extraction_status, extraction_confidence
  from jsonb_populate_recordset(null::public.questions, p_questions);

  insert into public.question_options (
    id, school_id, question_id, label, content_json, content_text, match_target, is_correct, order_index
  )
  select id, p_school_id, question_id, label, content_json, content_text, match_target, is_correct, order_index
  from jsonb_populate_recordset(null::public.question_options, p_options);

  insert into public.question_answer_keys (
    question_id, school_id, correct_option_ids, answer_value, answer_type, detection_source
  )
  select question_id, p_school_id, correct_option_ids, answer_value, answer_type, detection_source
  from jsonb_populate_recordset(null::public.question_answer_keys, p_answer_keys);

  update public.assignment_drafts
  set source_file = case when p_extraction is null then source_file else p_extraction->'source_file' end,
      import_settings = coalesce(p_extraction->'import_settings', import_settings),
      extraction_meta = coalesce(p_extraction->'extraction_meta', extraction_meta),
      updated_at = now()
  where id = p_draft_id and school_id = p_school_id;
end;
$$;

revoke all on function public.replace_assignment_draft_content(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.replace_assignment_draft_content(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, timestamptz) to authenticated;

-- Keep teacher extraction metadata out of the student attempt payload.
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


