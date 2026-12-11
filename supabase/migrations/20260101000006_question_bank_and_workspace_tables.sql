alter table public.classes
  add column if not exists allow_self_join boolean not null default true;

create table if not exists public.question_folders (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.question_folders(id) on delete cascade,
  subject_id uuid,
  name text not null,
  description text,
  color text not null default '#4f46e5',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_folders_subject_fk foreign key (subject_id, school_id)
    references public.subjects(id, school_id) on delete set null,
  constraint question_folders_owner_school_fk foreign key (owner_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint question_folders_id_school_unique unique (id, school_id)
);

create index if not exists idx_question_folders_owner on public.question_folders(school_id, owner_id);

drop trigger if exists set_question_folders_updated_at on public.question_folders;
create trigger set_question_folders_updated_at
  before update on public.question_folders
  for each row execute function public.set_updated_at();

create table if not exists public.question_bank_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  folder_id uuid,
  subject_id uuid,
  grade_id uuid,
  chapter text,
  topic text,
  question_type public.question_type not null,
  prompt_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  prompt_text text not null default '',
  options_json jsonb not null default '[]'::jsonb,
  answer_key jsonb not null default '{}'::jsonb,
  explanation_json jsonb,
  media_json jsonb not null default '[]'::jsonb,
  points numeric(8,2) not null default 1 check (points >= 0),
  difficulty public.difficulty_level not null default 'medium',
  tags text[] not null default '{}',
  is_favorite boolean not null default false,
  source_question_id uuid references public.questions(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_bank_folder_fk foreign key (folder_id, school_id)
    references public.question_folders(id, school_id) on delete set null,
  constraint question_bank_subject_fk foreign key (subject_id, school_id)
    references public.subjects(id, school_id) on delete set null,
  constraint question_bank_grade_fk foreign key (grade_id, school_id)
    references public.grades(id, school_id) on delete set null,
  constraint question_bank_owner_school_fk foreign key (owner_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint question_bank_id_school_unique unique (id, school_id)
);

create index if not exists idx_question_bank_owner on public.question_bank_items(school_id, owner_id, updated_at desc);
create index if not exists idx_question_bank_filters on public.question_bank_items(school_id, owner_id, subject_id, grade_id, difficulty, question_type);
create index if not exists idx_question_bank_folder on public.question_bank_items(folder_id);
create index if not exists idx_question_bank_favorite on public.question_bank_items(owner_id, is_favorite) where is_favorite = true;

drop trigger if exists set_question_bank_items_updated_at on public.question_bank_items;
create trigger set_question_bank_items_updated_at
  before update on public.question_bank_items
  for each row execute function public.set_updated_at();

create table if not exists public.question_bank_revisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  question_bank_item_id uuid not null,
  editor_id uuid references public.profiles(id) on delete set null,
  revision_number integer not null check (revision_number > 0),
  change_summary text not null default 'Updated question',
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  constraint qb_revisions_item_fk foreign key (question_bank_item_id, school_id)
    references public.question_bank_items(id, school_id) on delete cascade,
  constraint qb_revisions_unique unique (question_bank_item_id, revision_number)
);

create index if not exists idx_qb_revisions_item on public.question_bank_revisions(question_bank_item_id, revision_number desc);

create table if not exists public.class_announcements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  content text not null,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_announcements_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint class_announcements_author_fk foreign key (author_id, school_id)
    references public.profiles(id, school_id) on delete cascade
);

create index if not exists idx_class_announcements_class on public.class_announcements(class_id, is_pinned desc, created_at desc);

drop trigger if exists set_class_announcements_updated_at on public.class_announcements;
create trigger set_class_announcements_updated_at
  before update on public.class_announcements
  for each row execute function public.set_updated_at();

create table if not exists public.class_materials (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  material_type text not null default 'file' check (material_type in ('file', 'link')),
  storage_bucket text default 'class-materials',
  storage_path text,
  file_name text,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  external_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_materials_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint class_materials_uploader_fk foreign key (uploaded_by, school_id)
    references public.profiles(id, school_id) on delete cascade
);

create index if not exists idx_class_materials_class on public.class_materials(class_id, created_at desc);

drop trigger if exists set_class_materials_updated_at on public.class_materials;
create trigger set_class_materials_updated_at
  before update on public.class_materials
  for each row execute function public.set_updated_at();

create table if not exists public.student_teacher_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  student_id uuid not null,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  note text not null,
  is_shared_with_student boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_teacher_notes_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint student_teacher_notes_student_fk foreign key (student_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint student_teacher_notes_teacher_fk foreign key (teacher_id, school_id)
    references public.profiles(id, school_id) on delete cascade
);

create index if not exists idx_student_teacher_notes_lookup on public.student_teacher_notes(class_id, student_id, created_at desc);

drop trigger if exists set_student_teacher_notes_updated_at on public.student_teacher_notes;
create trigger set_student_teacher_notes_updated_at
  before update on public.student_teacher_notes
  for each row execute function public.set_updated_at();

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid,
  title text not null,
  description text,
  event_type text not null default 'personal' check (event_type in ('personal', 'exam', 'deadline', 'class_session', 'reminder')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  color text not null default '#4f46e5',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint calendar_events_user_school_fk foreign key (user_id, school_id)
    references public.profiles(id, school_id) on delete cascade
);

create index if not exists idx_calendar_events_user_date on public.calendar_events(school_id, user_id, starts_at);
create index if not exists idx_calendar_events_class_date on public.calendar_events(class_id, starts_at) where class_id is not null;

drop trigger if exists set_calendar_events_updated_at on public.calendar_events;
create trigger set_calendar_events_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();
