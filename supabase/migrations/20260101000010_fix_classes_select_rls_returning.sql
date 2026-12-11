-- Migration 0010: Allow class creator (and school admin) to pass SELECT RLS immediately
-- during INSERT ... RETURNING * without hitting the STABLE snapshot visibility issue
-- in public.is_teacher_of_class(id).

drop policy if exists "Teachers can view their classes and admins view all school classes" on public.classes;

create policy "Teachers can view their classes and admins view all school classes"
  on public.classes for select
  using (
    school_id = public.current_user_school_id()
    and (
      created_by = (select auth.uid())
      or public.is_school_admin()
      or public.is_teacher_of_class(id)
      or exists (
        select 1 from public.class_members cm
        where cm.class_id = classes.id
          and cm.student_id = (select auth.uid())
          and cm.status = 'active'
      )
    )
  );
