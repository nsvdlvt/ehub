-- Migration 0011: Class-centric workspace schema & strict class-scoped RLS
-- Ensures every assignment is bound to a specific class, links class exams,
-- and strictly isolates class assignments, materials, announcements, and attempts.

-- 1. Add class_id and assignment_kind to public.assignments
alter table public.assignments
  add column if not exists class_id uuid,
  add column if not exists assignment_kind text not null default 'assignment';

-- Backfill class_id from assignment_targets if any rows existed
update public.assignments a
set class_id = (
  select at.class_id
  from public.assignment_targets at
  where at.assignment_id = a.id
    and at.class_id is not null
  order by at.created_at asc
  limit 1
)
where a.class_id is null;

-- Add check constraint for assignment_kind
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'assignments_assignment_kind_check'
  ) then
    alter table public.assignments
      add constraint assignments_assignment_kind_check
      check (assignment_kind in ('assignment', 'exam'));
  end if;
end $$;

-- Add composite FK to classes(id, school_id)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'assignments_class_fk'
  ) then
    alter table public.assignments
      add constraint assignments_class_fk
      foreign key (class_id, school_id)
      references public.classes(id, school_id)
      on delete cascade;
  end if;
end $$;

-- Enforce NOT NULL class_id when no orphan rows exist
do $$
begin
  if not exists (select 1 from public.assignments where class_id is null) then
    alter table public.assignments alter column class_id set not null;
  end if;
end $$;

create index if not exists idx_assignments_class_kind_due
  on public.assignments(class_id, assignment_kind, status, due_at);

-- 2. Add optional class_id to public.exams for exams authored inside a class workspace
alter table public.exams
  add column if not exists class_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'exams_class_fk'
  ) then
    alter table public.exams
      add constraint exams_class_fk
      foreign key (class_id, school_id)
      references public.classes(id, school_id)
      on delete set null;
  end if;
end $$;

create index if not exists idx_exams_class_id
  on public.exams(class_id)
  where class_id is not null;

-- 3. Tighten can_student_access_assignment to enforce active membership in assignment.class_id
create or replace function public.can_student_access_assignment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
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
          select 1
          from public.assignment_targets at_any
          where at_any.assignment_id = a.id
        )
        or exists (
          select 1
          from public.assignment_targets at_cls
          where at_cls.assignment_id = a.id
            and at_cls.target_type = 'class'
            and at_cls.class_id = a.class_id
        )
        or exists (
          select 1
          from public.assignment_targets at_stu
          where at_stu.assignment_id = a.id
            and at_stu.target_type = 'student'
            and at_stu.student_id = auth.uid()
        )
      )
  );
$$;

-- 4. Tighten assignments RLS so teachers only access assignments in classes they manage
drop policy if exists "Teachers manage own assignments; students view assigned" on public.assignments;
drop policy if exists "Teachers can create assignments for own exams" on public.assignments;
drop policy if exists "Teachers can update own assignments" on public.assignments;
drop policy if exists "Teachers can delete draft assignments" on public.assignments;

create policy "Teachers manage class assignments; students view assigned"
  on public.assignments for select
  using (
    school_id = public.current_user_school_id()
    and (
      public.is_school_admin()
      or public.is_teacher_of_class(class_id)
      or public.can_student_access_assignment(id)
    )
  );

create policy "Teachers can create assignments inside managed classes"
  on public.assignments for insert
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher()
    and teacher_id = (select auth.uid())
    and public.is_teacher_of_class(class_id)
    and exists (
      select 1 from public.exams e
      where e.id = assignments.exam_id
        and e.school_id = assignments.school_id
        and (e.owner_id = (select auth.uid()) or public.is_school_admin())
    )
  );

create policy "Teachers can update assignments in managed classes"
  on public.assignments for update
  using (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  );

create policy "Teachers can delete draft assignments in managed classes"
  on public.assignments for delete
  using (
    school_id = public.current_user_school_id()
    and status = 'draft'
    and (public.is_school_admin() or public.is_teacher_of_class(class_id))
  );

-- 5. Allow teachers to view grading attempts / student statuses across their managed classes
drop policy if exists "Students view own assignment status; teachers view for their assignments" on public.assignment_student_status;
create policy "Students view own assignment status; teachers view for managed classes"
  on public.assignment_student_status for select
  using (
    school_id = public.current_user_school_id()
    and (
      student_id = (select auth.uid())
      or exists (
        select 1 from public.assignments a
        where a.id = assignment_student_status.assignment_id
          and (public.is_school_admin() or public.is_teacher_of_class(a.class_id))
      )
    )
  );

drop policy if exists "Students view own attempts; teachers view attempts on their assignments" on public.exam_attempts;
create policy "Students view own attempts; teachers view attempts in managed classes"
  on public.exam_attempts for select
  using (
    school_id = public.current_user_school_id()
    and (
      student_id = (select auth.uid())
      or exists (
        select 1 from public.assignments a
        where a.id = exam_attempts.assignment_id
          and (public.is_school_admin() or public.is_teacher_of_class(a.class_id))
      )
    )
  );
