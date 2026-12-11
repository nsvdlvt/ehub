-- =============================================================================
-- Migration 0012: Unified Class-Based Assignment & Exam System
-- =============================================================================

-- 1. Extend assignments with unified mode, timing, and file-submission settings
alter table public.assignments
  alter column exam_id drop not null,
  alter column exam_version_id drop not null;

alter table public.assignments
  add column if not exists assignment_mode text not null default 'interactive'
    check (assignment_mode in ('interactive', 'original_document', 'mixed')),
  add column if not exists description text,
  add column if not exists is_timed boolean not null default true,
  add column if not exists allow_early_submit boolean not null default true,
  add column if not exists auto_submit_on_expire boolean not null default true,
  add column if not exists allow_late_submission boolean not null default false,
  add column if not exists allow_resubmission boolean not null default false,
  add column if not exists max_files integer not null default 1
    check (max_files >= 1 and max_files <= 20),
  add column if not exists max_file_size_mb integer not null default 20
    check (max_file_size_mb >= 1 and max_file_size_mb <= 100),
  add column if not exists allowed_file_types text[] not null default array[
    'pdf', 'docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls', 'png', 'jpg', 'jpeg'
  ],
  add column if not exists show_feedback boolean not null default true,
  add column if not exists source_import_id uuid references public.exam_imports(id) on delete set null;

create index if not exists idx_assignments_class_mode
  on public.assignments(class_id, assignment_mode, status);

-- 2. Extend exam_attempts so original_document submissions work with zero schema duplication
alter table public.exam_attempts
  alter column exam_version_id drop not null;

alter table public.exam_attempts
  add column if not exists student_note text;

-- 3. assignment_files table for original documents, attachments, and source docs
create table if not exists public.assignment_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  storage_bucket text not null default 'assignment-files',
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size bigint not null check (file_size >= 0),
  file_role text not null default 'original_document'
    check (file_role in ('original_document', 'answer_key', 'attachment', 'import_source')),
  created_at timestamptz not null default now()
);

create index if not exists idx_assignment_files_assignment
  on public.assignment_files(assignment_id, created_at desc);

alter table public.assignment_files enable row level security;

drop policy if exists "Class members and teachers view assignment files" on public.assignment_files;
create policy "Class members and teachers view assignment files"
  on public.assignment_files for select
  using (
    school_id = public.current_user_school_id()
    and (
      public.is_school_admin()
      or exists (
        select 1 from public.assignments a
        where a.id = assignment_files.assignment_id
          and public.is_teacher_of_class(a.class_id)
      )
      or public.can_student_access_assignment(assignment_id)
    )
  );

drop policy if exists "Teachers manage assignment files in managed classes" on public.assignment_files;
create policy "Teachers manage assignment files in managed classes"
  on public.assignment_files for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_files.assignment_id
        and (public.is_school_admin() or public.is_teacher_of_class(a.class_id))
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_files.assignment_id
        and (public.is_school_admin() or public.is_teacher_of_class(a.class_id))
    )
  );

-- 4. submission_files table for multi-file student submissions
create table if not exists public.submission_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  storage_bucket text not null default 'student-submissions',
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size bigint not null check (file_size >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_submission_files_attempt
  on public.submission_files(attempt_id, created_at asc);

create index if not exists idx_submission_files_assignment
  on public.submission_files(assignment_id, student_id);

alter table public.submission_files enable row level security;

drop policy if exists "Students view own submission files; teachers view class submissions" on public.submission_files;
create policy "Students view own submission files; teachers view class submissions"
  on public.submission_files for select
  using (
    school_id = public.current_user_school_id()
    and (
      student_id = (select auth.uid())
      or public.is_school_admin()
      or exists (
        select 1 from public.assignments a
        where a.id = submission_files.assignment_id
          and public.is_teacher_of_class(a.class_id)
      )
    )
  );

drop policy if exists "Students upload submission files to active attempt" on public.submission_files;
create policy "Students upload submission files to active attempt"
  on public.submission_files for insert
  with check (
    school_id = public.current_user_school_id()
    and student_id = (select auth.uid())
    and exists (
      select 1 from public.exam_attempts ea
      where ea.id = submission_files.attempt_id
        and ea.student_id = (select auth.uid())
        and ea.status = 'in_progress'
    )
  );

drop policy if exists "Students delete own files before submission" on public.submission_files;
create policy "Students delete own files before submission"
  on public.submission_files for delete
  using (
    school_id = public.current_user_school_id()
    and student_id = (select auth.uid())
    and exists (
      select 1 from public.exam_attempts ea
      where ea.id = submission_files.attempt_id
        and ea.student_id = (select auth.uid())
        and ea.status = 'in_progress'
    )
  );

-- 5. Update assignments INSERT RLS to permit original_document assignments without exam_id
drop policy if exists "Teachers can create assignments inside managed classes" on public.assignments;
create policy "Teachers can create assignments inside managed classes"
  on public.assignments for insert
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher()
    and teacher_id = (select auth.uid())
    and public.is_teacher_of_class(class_id)
    and (
      exam_id is null
      or exists (
        select 1 from public.exams e
        where e.id = assignments.exam_id
          and e.school_id = assignments.school_id
          and (e.owner_id = (select auth.uid()) or public.is_school_admin())
      )
    )
  );

-- 6. Storage buckets & MIME configuration (create private assignment-files bucket + expand student-submissions)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assignment-files',
  'assignment-files',
  false,
  52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
where id = 'student-submissions';

update storage.buckets
set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
where id = 'exam-imports';

drop policy if exists "Teachers manage assignment files storage in school folder" on storage.objects;
create policy "Teachers manage assignment files storage in school folder"
  on storage.objects for all
  using (
    bucket_id = 'assignment-files'
    and public.is_teacher()
    and (storage.foldername(name))[1] = (public.current_user_school_id())::text
  )
  with check (
    bucket_id = 'assignment-files'
    and public.is_teacher()
    and (storage.foldername(name))[1] = (public.current_user_school_id())::text
  );

drop policy if exists "Class students read assignment files in school folder" on storage.objects;
create policy "Class students read assignment files in school folder"
  on storage.objects for select
  using (
    bucket_id = 'assignment-files'
    and (storage.foldername(name))[1] = (public.current_user_school_id())::text
    and exists (
      select 1 from public.assignment_files af
      where af.storage_path = name
        and public.can_student_access_assignment(af.assignment_id)
    )
  );
