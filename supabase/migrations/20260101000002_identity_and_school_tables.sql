-- Migration 0002: Identity and School multi-tenant foundation tables
-- EHub Online Examination Platform

-- =============================================================================
-- SCHOOLS & INVITATIONS
-- =============================================================================
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  code text not null unique,
  teacher_join_code text not null unique,
  student_join_code text not null unique,
  domain text,
  timezone text not null default 'UTC',
  logo_url text,
  is_active boolean not null default true,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schools_codes_distinct check (teacher_join_code <> student_join_code)
);

create trigger set_schools_updated_at
  before update on public.schools
  for each row execute function public.set_updated_at();

create table if not exists public.school_invitations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  code text not null unique,
  email text,
  role public.app_role not null,
  class_id uuid, -- Optional class pre-assignment (FK added after classes table)
  max_uses integer not null default 1 check (max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0 and uses_count <= max_uses),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_invitations_allowed_roles check (role in ('teacher', 'student'))
);

create index idx_school_invitations_school_id on public.school_invitations(school_id);
create index idx_school_invitations_code on public.school_invitations(code) where is_active = true;

create trigger set_school_invitations_updated_at
  before update on public.school_invitations
  for each row execute function public.set_updated_at();

-- =============================================================================
-- IDENTITY: PROFILES & USER ROLES
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id) on delete restrict,
  email text not null,
  full_name text not null default '',
  avatar_url text,
  phone text,
  student_code text,
  teacher_code text,
  bio text,
  onboarding_completed boolean not null default false,
  is_active boolean not null default true,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_id_school_unique unique (id, school_id)
);

create index idx_profiles_school_id on public.profiles(school_id);
create index idx_profiles_email on public.profiles(lower(email));

create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  role public.app_role not null,
  granted_by uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_roles_user_school_role_unique unique (user_id, school_id, role)
);

create index idx_user_roles_user_id on public.user_roles(user_id);
create index idx_user_roles_school_role on public.user_roles(school_id, role) where is_active = true;

create trigger set_user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

-- =============================================================================
-- SCHOOL STRUCTURE: YEARS, GRADES, SUBJECTS, CLASSES, MEMBERS
-- =============================================================================
create table if not exists public.school_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_years_dates_valid check (ends_on > starts_on),
  constraint school_years_school_name_unique unique (school_id, name),
  constraint school_years_id_school_unique unique (id, school_id)
);

create unique index idx_school_years_single_current
  on public.school_years(school_id)
  where is_current = true;

create trigger set_school_years_updated_at
  before update on public.school_years
  for each row execute function public.set_updated_at();

create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  level_order integer not null check (level_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint grades_school_name_unique unique (school_id, name),
  constraint grades_id_school_unique unique (id, school_id)
);

create index idx_grades_school_order on public.grades(school_id, level_order);

create trigger set_grades_updated_at
  before update on public.grades
  for each row execute function public.set_updated_at();

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  color text not null default '#3b82f6',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subjects_school_code_unique unique (school_id, code),
  constraint subjects_id_school_unique unique (id, school_id)
);

create index idx_subjects_school_id on public.subjects(school_id);

create trigger set_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  school_year_id uuid not null,
  grade_id uuid,
  name text not null,
  code text not null,
  description text,
  room text,
  is_archived boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint classes_school_year_fk foreign key (school_year_id, school_id)
    references public.school_years(id, school_id) on delete restrict,
  constraint classes_grade_fk foreign key (grade_id, school_id)
    references public.grades(id, school_id) on delete set null,
  constraint classes_school_year_code_unique unique (school_id, school_year_id, code),
  constraint classes_id_school_unique unique (id, school_id)
);

create index idx_classes_school_year on public.classes(school_id, school_year_id);
create index idx_classes_grade on public.classes(grade_id);

create trigger set_classes_updated_at
  before update on public.classes
  for each row execute function public.set_updated_at();

alter table public.school_invitations
  add constraint school_invitations_class_fk
  foreign key (class_id, school_id)
  references public.classes(id, school_id)
  on delete set null;

create table if not exists public.class_members (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  roll_number text,
  status text not null default 'active' check (status in ('active', 'transferred', 'dropped')),
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_members_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint class_members_student_school_fk foreign key (student_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint class_members_unique unique (class_id, student_id)
);

create index idx_class_members_student on public.class_members(student_id, status);
create index idx_class_members_class on public.class_members(class_id, status);

create trigger set_class_members_updated_at
  before update on public.class_members
  for each row execute function public.set_updated_at();

create table if not exists public.teacher_classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null,
  subject_id uuid,
  is_homeroom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teacher_classes_class_fk foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  constraint teacher_classes_subject_fk foreign key (subject_id, school_id)
    references public.subjects(id, school_id) on delete set null,
  constraint teacher_classes_teacher_school_fk foreign key (teacher_id, school_id)
    references public.profiles(id, school_id) on delete cascade,
  constraint teacher_classes_unique unique (teacher_id, class_id, subject_id)
);

create index idx_teacher_classes_teacher on public.teacher_classes(teacher_id);
create index idx_teacher_classes_class on public.teacher_classes(class_id);

create trigger set_teacher_classes_updated_at
  before update on public.teacher_classes
  for each row execute function public.set_updated_at();

-- Trigger to auto-create bare profile row when a new auth.users row is created
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, onboarding_completed)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.raw_user_meta_data ->> 'avatar_url',
    false
  )
  on conflict (id) do update
  set
    email = excluded.email,
    avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
