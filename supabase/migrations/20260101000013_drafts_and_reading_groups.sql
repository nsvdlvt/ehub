-- =============================================================================
-- Migration 0013: Independent Assignment Drafts, Reading Groups & Extraction Persistence
-- =============================================================================

-- 1. Update assignments constraints & metadata for 3 workflows + scheduling + solution visibility
alter table public.assignments
  drop constraint if exists assignments_assignment_mode_check;

alter table public.assignments
  add constraint assignments_assignment_mode_check
  check (
    assignment_mode in (
      'interactive',
      'interactive_import',
      'interactive_manual',
      'original_document',
      'mixed'
    )
  );

alter table public.assignments
  add column if not exists solution_visible_to_students boolean not null default false,
  add column if not exists scheduled_publish_at timestamptz;

-- Expand assignment_files file_role to support supporting attachments and detailed solution files
alter table public.assignment_files
  drop constraint if exists assignment_files_file_role_check;

alter table public.assignment_files
  add constraint assignment_files_file_role_check
  check (
    file_role in (
      'original_document',
      'supporting_attachment',
      'solution_file',
      'answer_key',
      'attachment',
      'import_source'
    )
  );

-- 2. Assignment Drafts (persisted workspace across Import/Manual/Document -> Review -> Publish)
create table if not exists public.assignment_drafts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  creation_mode text not null
    check (creation_mode in ('interactive_import', 'interactive_manual', 'original_document')),
  title text not null default '',
  description text,
  instructions text,
  source_file jsonb,
  files_json jsonb not null default '[]'::jsonb,
  solution_file jsonb,
  import_settings jsonb not null default '{}'::jsonb,
  extraction_meta jsonb not null default '{}'::jsonb,
  config_json jsonb not null default '{}'::jsonb,
  published_assignment_id uuid references public.assignments(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_assignment_drafts_teacher_class
  on public.assignment_drafts(class_id, teacher_id, created_at desc);

drop trigger if exists set_assignment_drafts_updated_at on public.assignment_drafts;
create trigger set_assignment_drafts_updated_at
  before update on public.assignment_drafts
  for each row execute function public.set_updated_at();

alter table public.assignment_drafts enable row level security;

drop policy if exists "Teachers manage own class assignment drafts" on public.assignment_drafts;
create policy "Teachers manage own class assignment drafts"
  on public.assignment_drafts for all
  using (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or (teacher_id = (select auth.uid()) and public.is_teacher_of_class(class_id)))
  )
  with check (
    school_id = public.current_user_school_id()
    and teacher_id = (select auth.uid())
    and public.is_teacher_of_class(class_id)
  );

-- 3. Reading Groups (shared passages without duplicating text per question)
create table if not exists public.reading_groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  draft_id uuid references public.assignment_drafts(id) on delete cascade,
  exam_version_id uuid references public.exam_versions(id) on delete cascade,
  title text not null default 'Reading Passage',
  instructions text,
  passage_content jsonb not null default '{"type":"doc","content":[]}'::jsonb,
  passage_text text not null default '',
  passage_media jsonb not null default '[]'::jsonb,
  passage_type text not null default 'comprehension'
    check (passage_type in ('comprehension', 'cloze', 'multi_text', 'advertisement', 'matching_headings')),
  order_index integer not null default 0,
  source_page integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reading_groups_draft on public.reading_groups(draft_id, order_index);
create index if not exists idx_reading_groups_version on public.reading_groups(exam_version_id, order_index);

drop trigger if exists set_reading_groups_updated_at on public.reading_groups;
create trigger set_reading_groups_updated_at
  before update on public.reading_groups
  for each row execute function public.set_updated_at();

alter table public.reading_groups enable row level security;

drop policy if exists "Teachers manage reading groups in school" on public.reading_groups;
create policy "Teachers manage reading groups in school"
  on public.reading_groups for all
  using (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
  );

drop policy if exists "Students read reading groups for accessible versions" on public.reading_groups;
create policy "Students read reading groups for accessible versions"
  on public.reading_groups for select
  using (
    school_id = public.current_user_school_id()
    and exam_version_id is not null
    and exists (
      select 1 from public.assignments a
      where a.exam_version_id = reading_groups.exam_version_id
        and public.can_student_access_assignment(a.id)
    )
  );

-- 4. Extend questions for draft persistence, reading groups, explanations, source tracking & confidence
alter table public.questions
  alter column exam_id drop not null,
  alter column exam_version_id drop not null;

alter table public.questions
  add column if not exists draft_id uuid references public.assignment_drafts(id) on delete cascade,
  add column if not exists reading_group_id uuid references public.reading_groups(id) on delete set null,
  add column if not exists source_file text,
  add column if not exists source_page integer,
  add column if not exists source_region jsonb,
  add column if not exists raw_ocr_text text,
  add column if not exists extraction_status text not null default 'confirmed'
    check (extraction_status in ('auto_extracted', 'needs_review', 'confirmed')),
  add column if not exists extraction_confidence text not null default 'high'
    check (extraction_confidence in ('high', 'medium', 'low')),
  add column if not exists explanation_media jsonb not null default '[]'::jsonb,
  add column if not exists explanation_source text,
  add column if not exists explanation_confidence text,
  add column if not exists teacher_notes text;

create index if not exists idx_questions_draft_order on public.questions(draft_id, order_index);
create index if not exists idx_questions_reading_group on public.questions(reading_group_id);

drop policy if exists "Teachers manage questions in own assignment drafts" on public.questions;
create policy "Teachers manage questions in own assignment drafts"
  on public.questions for all
  using (
    school_id = public.current_user_school_id()
    and draft_id is not null
    and exists (
      select 1 from public.assignment_drafts d
      where d.id = questions.draft_id
        and (public.is_school_admin() or d.teacher_id = (select auth.uid()))
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and draft_id is not null
    and exists (
      select 1 from public.assignment_drafts d
      where d.id = questions.draft_id
        and (public.is_school_admin() or d.teacher_id = (select auth.uid()))
    )
  );

drop policy if exists "Teachers manage options in own assignment drafts" on public.question_options;
create policy "Teachers manage options in own assignment drafts"
  on public.question_options for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      join public.assignment_drafts d on d.id = q.draft_id
      where q.id = question_options.question_id
        and (public.is_school_admin() or d.teacher_id = (select auth.uid()))
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      join public.assignment_drafts d on d.id = q.draft_id
      where q.id = question_options.question_id
        and (public.is_school_admin() or d.teacher_id = (select auth.uid()))
    )
  );

-- 5. Dedicated Answer Keys table (teacher-only RLS; synced cleanly with question_options/questions)
create table if not exists public.question_answer_keys (
  question_id uuid primary key references public.questions(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  correct_option_ids uuid[] not null default '{}',
  answer_value text,
  answer_type text not null default 'single_choice',
  detection_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_question_answer_keys_updated_at on public.question_answer_keys;
create trigger set_question_answer_keys_updated_at
  before update on public.question_answer_keys
  for each row execute function public.set_updated_at();

alter table public.question_answer_keys enable row level security;

drop policy if exists "Only teachers and admins access question answer keys" on public.question_answer_keys;
create policy "Only teachers and admins access question answer keys"
  on public.question_answer_keys for all
  using (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
  );

-- 6. Update get_attempt_questions_sanitized to include reading_group metadata (never answer keys or explanations)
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
          ) order by o.order_index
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
