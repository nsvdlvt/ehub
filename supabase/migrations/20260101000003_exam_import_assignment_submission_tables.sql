-- Migration 0003: Exam, Import, Assignment, Submission, and System tables
-- EHub Online Examination Platform

-- =============================================================================
-- EXAM MANAGEMENT
-- =============================================================================
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  subject_id uuid,
  grade_id uuid,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  description text,
  instructions text,
  status public.exam_status not null default 'draft',
  default_duration_minutes integer not null default 45 check (default_duration_minutes > 0),
  total_points numeric(8,2) not null default 0 check (total_points >= 0),
  question_bank_tags text[] not null default '{}',
  current_version_id uuid, -- Set after initial exam_version creation
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exams_subject_fk foreign key (subject_id, school_id)
    references public.subjects(id, school_id) on delete set null,
  constraint exams_grade_fk foreign key (grade_id, school_id)
    references public.grades(id, school_id) on delete set null,
  constraint exams_owner_school_fk foreign key (owner_id, school_id)
    references public.profiles(id, school_id) on delete restrict,
  constraint exams_id_school_unique unique (id, school_id)
);

create index idx_exams_school_owner on public.exams(school_id, owner_id);
create index idx_exams_subject on public.exams(subject_id);
create index idx_exams_status on public.exams(school_id, status) where is_archived = false;

create trigger set_exams_updated_at
  before update on public.exams
  for each row execute function public.set_updated_at();

create table if not exists public.exam_versions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  exam_id uuid not null,
  version_number integer not null check (version_number > 0),
  title text not null,
  instructions text,
  total_points numeric(8,2) not null default 0 check (total_points >= 0),
  is_locked boolean not null default false,
  locked_at timestamptz,
  snapshot_metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_versions_exam_fk foreign key (exam_id, school_id)
    references public.exams(id, school_id) on delete cascade,
  constraint exam_versions_unique unique (exam_id, version_number),
  constraint exam_versions_id_school_unique unique (id, school_id),
  constraint exam_versions_id_exam_unique unique (id, exam_id)
);

create index idx_exam_versions_exam on public.exam_versions(exam_id, version_number desc);

create trigger set_exam_versions_updated_at
  before update on public.exam_versions
  for each row execute function public.set_updated_at();

alter table public.exams
  add constraint exams_current_version_fk
  foreign key (current_version_id, id)
  references public.exam_versions(id, exam_id)
  on delete set null;

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  exam_id uuid not null,
  exam_version_id uuid not null,
  question_type public.question_type not null,
  order_index integer not null default 0 check (order_index >= 0),
  prompt_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  prompt_text text not null default '',
  answer_key jsonb not null default '{}'::jsonb,
  explanation_json jsonb,
  points numeric(8,2) not null default 1 check (points >= 0),
  difficulty public.difficulty_level not null default 'medium',
  tags text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_version_fk foreign key (exam_version_id, school_id)
    references public.exam_versions(id, school_id) on delete cascade,
  constraint questions_exam_fk foreign key (exam_id, school_id)
    references public.exams(id, school_id) on delete cascade,
  constraint questions_id_school_unique unique (id, school_id)
);

create index idx_questions_version_order on public.questions(exam_version_id, order_index);
create index idx_questions_exam on public.questions(exam_id);

create trigger set_questions_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create table if not exists public.question_options (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  question_id uuid not null,
  label text not null default '',
  content_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  content_text text not null default '',
  match_target text, -- Used for matching questions (right-hand side value)
  is_correct boolean not null default false,
  order_index integer not null default 0 check (order_index >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_options_question_fk foreign key (question_id, school_id)
    references public.questions(id, school_id) on delete cascade,
  constraint question_options_id_school_unique unique (id, school_id)
);

create index idx_question_options_question_order on public.question_options(question_id, order_index);

create trigger set_question_options_updated_at
  before update on public.question_options
  for each row execute function public.set_updated_at();

create table if not exists public.question_media (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  question_id uuid not null,
  media_type text not null check (media_type in ('image', 'audio', 'attachment')),
  storage_bucket text not null default 'question-media',
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  caption text,
  order_index integer not null default 0,
  created_at timestamptz not null default now(),
  constraint question_media_question_fk foreign key (question_id, school_id)
    references public.questions(id, school_id) on delete cascade
);

create index idx_question_media_question on public.question_media(question_id);

-- Immutability guard: locked exam versions cannot be modified in-place
create or replace function public.prevent_locked_version_mutation()
returns trigger
language plpgsql
as $$
declare
  v_version_id uuid;
  v_locked boolean;
begin
  if tg_table_name = 'questions' then
    v_version_id := coalesce(new.exam_version_id, old.exam_version_id);
  elsif tg_table_name = 'question_options' then
    select q.exam_version_id into v_version_id
    from public.questions q
    where q.id = coalesce(new.question_id, old.question_id);
  elsif tg_table_name = 'question_media' then
    select q.exam_version_id into v_version_id
    from public.questions q
    where q.id = coalesce(new.question_id, old.question_id);
  end if;

  if v_version_id is not null then
    select is_locked into v_locked from public.exam_versions where id = v_version_id;
    if v_locked is true then
      raise exception 'Cannot modify questions/options/media of a locked exam version (%). Create a new version instead.', v_version_id;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_locked_questions
  before insert or update or delete on public.questions
  for each row execute function public.prevent_locked_version_mutation();

create trigger guard_locked_question_options
  before insert or update or delete on public.question_options
  for each row execute function public.prevent_locked_version_mutation();

create trigger guard_locked_question_media
  before insert or update or delete on public.question_media
  for each row execute function public.prevent_locked_version_mutation();

-- =============================================================================
-- EXAM IMPORTS & OCR PAGES
-- =============================================================================
create table if not exists public.exam_imports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  target_exam_id uuid,
  file_name text not null,
  file_type text not null check (file_type in ('pdf', 'docx', 'png', 'jpg', 'jpeg')),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  storage_bucket text not null default 'exam-imports',
  storage_path text not null,
  provider_name text not null default 'manual_fallback',
  status public.import_status not null default 'uploaded',
  parsed_questions jsonb not null default '[]'::jsonb,
  raw_extracted_text text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_imports_exam_fk foreign key (target_exam_id, school_id)
    references public.exams(id, school_id) on delete set null,
  constraint exam_imports_uploader_school_fk foreign key (uploaded_by, school_id)
    references public.profiles(id, school_id) on delete restrict,
  constraint exam_imports_id_school_unique unique (id, school_id)
);

create index idx_exam_imports_school_uploader on public.exam_imports(school_id, uploaded_by);

create trigger set_exam_imports_updated_at
  before update on public.exam_imports
  for each row execute function public.set_updated_at();

create table if not exists public.import_pages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  import_id uuid not null,
  page_number integer not null check (page_number > 0),
  image_storage_path text,
  extracted_text text,
  ocr_confidence numeric(5,2),
  ocr_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint import_pages_import_fk foreign key (import_id, school_id)
    references public.exam_imports(id, school_id) on delete cascade,
  constraint import_pages_unique unique (import_id, page_number)
);

create trigger set_import_pages_updated_at
  before update on public.import_pages
  for each row execute function public.set_updated_at();

-- =============================================================================
-- ASSIGNMENTS & TARGETS
-- =============================================================================
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  exam_id uuid not null,
  exam_version_id uuid not null,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  instructions text,
  starts_at timestamptz,
  due_at timestamptz,
  duration_minutes integer not null check (duration_minutes > 0),
  max_attempts integer not null default 1 check (max_attempts > 0),
  shuffle_questions boolean not null default false,
  shuffle_options boolean not null default false,
  result_visibility public.result_visibility_mode not null default 'immediate_with_answers',
  results_released boolean not null default false,
  status public.assignment_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignments_exam_fk foreign key (exam_id, school_id)
    references public.exams(id, school_id) on delete restrict,
  constraint assignments_version_fk foreign key (exam_version_id, school_id)
    references public.exam_versions(id, school_id) on delete restrict,
  constraint assignments_teacher_school_fk foreign key (teacher_id, school_id)
    references public.profiles(id, school_id) on delete restrict,
  constraint assignments_window_valid check (due_at is null or starts_at is null or due_at > starts_at),
  constraint assignments_id_school_unique unique (id, school_id)
);

create index idx_assignments_school_teacher on public.assignments(school_id, teacher_id);
create index idx_assignments_status_due on public.assignments(school_id, status, due_at);

create trigger set_assignments_updated_at
  before update on public.assignments
  for each row execute function public.set_updated_at();

create table if not exists public.assignment_targets (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  assignment_id uuid not null,
  target_type text not null check (target_type in ('class', 'student')),
  class_id uuid,
  student_id uuid,
  created_at timestamptz not null default now(),
  constraint assignment_targets_assignment_fk foreign key (assignment_id, school_id)
    references public.assignments(id, school_id) on delete cascade,
  constraint assignment_targets_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint assignment_targets_student_fk foreign key (student_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint assignment_targets_exclusive check (
    (target_type = 'class' and class_id is not null and student_id is null) or
    (target_type = 'student' and student_id is not null and class_id is null)
  )
);

create unique index idx_assignment_targets_class_unique
  on public.assignment_targets(assignment_id, class_id)
  where class_id is not null;

create unique index idx_assignment_targets_student_unique
  on public.assignment_targets(assignment_id, student_id)
  where student_id is not null;

-- =============================================================================
-- SUBMISSIONS, ATTEMPTS & GRADING
-- =============================================================================
create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  assignment_id uuid not null,
  exam_version_id uuid not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  attempt_number integer not null default 1 check (attempt_number > 0),
  status public.attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  graded_at timestamptz,
  auto_score numeric(8,2) not null default 0,
  manual_score numeric(8,2) not null default 0,
  total_score numeric(8,2) not null default 0,
  max_score numeric(8,2) not null default 0,
  teacher_feedback text,
  flagged_question_ids uuid[] not null default '{}',
  question_order uuid[] not null default '{}',
  last_saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_attempts_assignment_fk foreign key (assignment_id, school_id)
    references public.assignments(id, school_id) on delete restrict,
  constraint exam_attempts_version_fk foreign key (exam_version_id, school_id)
    references public.exam_versions(id, school_id) on delete restrict,
  constraint exam_attempts_student_school_fk foreign key (student_id, school_id)
    references public.profiles(id, school_id) on delete restrict,
  constraint exam_attempts_unique unique (assignment_id, student_id, attempt_number),
  constraint exam_attempts_id_school_unique unique (id, school_id)
);

create index idx_exam_attempts_student on public.exam_attempts(student_id, status);
create index idx_exam_attempts_assignment on public.exam_attempts(assignment_id, status);

create trigger set_exam_attempts_updated_at
  before update on public.exam_attempts
  for each row execute function public.set_updated_at();

create table if not exists public.assignment_student_status (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  assignment_id uuid not null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'submitted', 'graded')),
  attempts_used integer not null default 0 check (attempts_used >= 0),
  best_score numeric(8,2),
  latest_attempt_id uuid references public.exam_attempts(id) on delete set null,
  last_activity_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignment_student_status_assignment_fk foreign key (assignment_id, school_id)
    references public.assignments(id, school_id) on delete cascade,
  constraint assignment_student_status_student_fk foreign key (student_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint assignment_student_status_unique unique (assignment_id, student_id)
);

create index idx_assignment_student_status_student on public.assignment_student_status(student_id);

create trigger set_assignment_student_status_updated_at
  before update on public.assignment_student_status
  for each row execute function public.set_updated_at();

create table if not exists public.student_answers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  attempt_id uuid not null,
  question_id uuid not null,
  answer_data jsonb not null default '{}'::jsonb,
  is_flagged boolean not null default false,
  is_correct boolean,
  points_awarded numeric(8,2),
  max_points numeric(8,2),
  grader_feedback text,
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_answers_attempt_fk foreign key (attempt_id, school_id)
    references public.exam_attempts(id, school_id) on delete cascade,
  constraint student_answers_question_fk foreign key (question_id, school_id)
    references public.questions(id, school_id) on delete restrict,
  constraint student_answers_unique unique (attempt_id, question_id)
);

create index idx_student_answers_attempt on public.student_answers(attempt_id);

create trigger set_student_answers_updated_at
  before update on public.student_answers
  for each row execute function public.set_updated_at();

create table if not exists public.grading_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  attempt_id uuid not null,
  question_id uuid,
  grader_id uuid references public.profiles(id) on delete set null,
  previous_score numeric(8,2),
  new_score numeric(8,2) not null,
  feedback text,
  grading_type text not null check (grading_type in ('auto', 'manual', 'adjustment')),
  created_at timestamptz not null default now(),
  constraint grading_records_attempt_fk foreign key (attempt_id, school_id)
    references public.exam_attempts(id, school_id) on delete cascade,
  constraint grading_records_question_fk foreign key (question_id, school_id)
    references public.questions(id, school_id) on delete set null
);

create index idx_grading_records_attempt on public.grading_records(attempt_id, created_at desc);

-- =============================================================================
-- SYSTEM: NOTIFICATIONS & AUDIT LOGS
-- =============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null,
  title text not null,
  body text not null,
  link text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_notifications_school_created on public.notifications(school_id, created_at desc);

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint user_notifications_unique unique (notification_id, user_id)
);

create index idx_user_notifications_user_unread on public.user_notifications(user_id, is_read, created_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_school_created on public.audit_logs(school_id, created_at desc);
create index idx_audit_logs_actor on public.audit_logs(actor_id, created_at desc);
