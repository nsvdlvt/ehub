create or replace function public.join_class_by_code(p_class_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_school_id uuid;
  v_class record;
  v_clean_code text := upper(trim(coalesce(p_class_code, '')));
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_student() then
    raise exception 'Only enrolled students can join classes by code';
  end if;

  if v_clean_code = '' then
    raise exception 'Class code is required';
  end if;

  v_school_id := public.current_user_school_id();
  if v_school_id is null then
    raise exception 'Complete school onboarding before joining a class';
  end if;

  select id, name, code, allow_self_join, is_archived
  into v_class
  from public.classes
  where school_id = v_school_id
    and upper(code) = v_clean_code
  order by created_at desc
  limit 1;

  if not found then
    raise exception 'No class found with code % in your school', v_clean_code;
  end if;

  if v_class.is_archived then
    raise exception 'This class has been archived and is no longer accepting members';
  end if;

  if not v_class.allow_self_join then
    raise exception 'Self-enrollment is disabled for this class. Ask your teacher to add you.';
  end if;

  insert into public.class_members (school_id, class_id, student_id, status)
  values (v_school_id, v_class.id, v_user_id, 'active')
  on conflict (class_id, student_id) do update
  set status = 'active', updated_at = now();

  insert into public.audit_logs (school_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    v_school_id,
    v_user_id,
    'class.student_self_joined',
    'class',
    v_class.id,
    jsonb_build_object('class_code', v_class.code)
  );

  return jsonb_build_object(
    'class_id', v_class.id,
    'class_name', v_class.name,
    'class_code', v_class.code
  );
end;
$$;

revoke execute on function public.join_class_by_code(text) from public, anon;

create or replace function public.get_class_members_directory(p_class_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_school_id uuid := public.current_user_school_id();
  v_allowed boolean := false;
  v_teachers jsonb;
  v_students jsonb;
begin
  if v_user_id is null or v_school_id is null then
    raise exception 'Unauthorized';
  end if;

  v_allowed := public.is_teacher_of_class(p_class_id)
    or exists (
      select 1 from public.class_members cm
      where cm.class_id = p_class_id
        and cm.school_id = v_school_id
        and cm.student_id = v_user_id
        and cm.status = 'active'
    );

  if not v_allowed then
    raise exception 'Access denied to class directory';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'full_name', p.full_name,
      'avatar_url', p.avatar_url,
      'is_homeroom', tc.is_homeroom,
      'subject_name', s.name
    ) order by tc.is_homeroom desc, p.full_name asc
  ), '[]'::jsonb)
  into v_teachers
  from public.teacher_classes tc
  join public.profiles p on p.id = tc.teacher_id
  left join public.subjects s on s.id = tc.subject_id
  where tc.class_id = p_class_id
    and tc.school_id = v_school_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'full_name', p.full_name,
      'avatar_url', p.avatar_url,
      'roll_number', cm.roll_number,
      'joined_at', cm.joined_at
    ) order by p.full_name asc
  ), '[]'::jsonb)
  into v_students
  from public.class_members cm
  join public.profiles p on p.id = cm.student_id
  where cm.class_id = p_class_id
    and cm.school_id = v_school_id
    and cm.status = 'active';

  return jsonb_build_object(
    'teachers', v_teachers,
    'students', v_students
  );
end;
$$;

revoke execute on function public.get_class_members_directory(uuid) from public, anon;

alter table public.question_folders enable row level security;
alter table public.question_bank_items enable row level security;
alter table public.question_bank_revisions enable row level security;
alter table public.class_announcements enable row level security;
alter table public.class_materials enable row level security;
alter table public.student_teacher_notes enable row level security;
alter table public.calendar_events enable row level security;

create policy "Teachers manage own question folders"
  on public.question_folders for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and (owner_id = (select auth.uid()) or public.is_school_admin())
    and (public.is_teacher() or public.is_school_admin())
  )
  with check (
    school_id = public.current_user_school_id()
    and owner_id = (select auth.uid())
    and (public.is_teacher() or public.is_school_admin())
  );

create policy "Teachers manage own question bank items"
  on public.question_bank_items for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and (owner_id = (select auth.uid()) or public.is_school_admin())
    and (public.is_teacher() or public.is_school_admin())
  )
  with check (
    school_id = public.current_user_school_id()
    and owner_id = (select auth.uid())
    and (public.is_teacher() or public.is_school_admin())
  );

create policy "Teachers manage own question bank revisions"
  on public.question_bank_revisions for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.question_bank_items qbi
      where qbi.id = question_bank_revisions.question_bank_item_id
        and (qbi.owner_id = (select auth.uid()) or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.question_bank_items qbi
      where qbi.id = question_bank_revisions.question_bank_item_id
        and (qbi.owner_id = (select auth.uid()) or public.is_school_admin())
    )
  );

create policy "Class members and teachers view class announcements"
  on public.class_announcements for select
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and (
      public.is_teacher_of_class(class_id)
      or exists (
        select 1 from public.class_members cm
        where cm.class_id = class_announcements.class_id
          and cm.student_id = (select auth.uid())
          and cm.status = 'active'
      )
    )
  );

create policy "Teachers manage announcements in their classes"
  on public.class_announcements for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and public.is_teacher_of_class(class_id)
  )
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher_of_class(class_id)
    and author_id = (select auth.uid())
  );

create policy "Class members and teachers view class materials"
  on public.class_materials for select
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and (
      public.is_teacher_of_class(class_id)
      or exists (
        select 1 from public.class_members cm
        where cm.class_id = class_materials.class_id
          and cm.student_id = (select auth.uid())
          and cm.status = 'active'
      )
    )
  );

create policy "Teachers manage materials in their classes"
  on public.class_materials for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and public.is_teacher_of_class(class_id)
  )
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher_of_class(class_id)
    and uploaded_by = (select auth.uid())
  );

create policy "Teachers view and manage notes for students in their classes"
  on public.student_teacher_notes for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and public.is_teacher_of_class(class_id)
  )
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher_of_class(class_id)
    and teacher_id = (select auth.uid())
  );

create policy "Students view shared teacher notes"
  on public.student_teacher_notes for select
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and student_id = (select auth.uid())
    and is_shared_with_student = true
  );

create policy "Users manage own calendar events"
  on public.calendar_events for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and user_id = (select auth.uid())
  )
  with check (
    school_id = public.current_user_school_id()
    and user_id = (select auth.uid())
  );

create policy "Class members view class calendar events"
  on public.calendar_events for select
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and class_id is not null
    and (
      public.is_teacher_of_class(class_id)
      or exists (
        select 1 from public.class_members cm
        where cm.class_id = calendar_events.class_id
          and cm.student_id = (select auth.uid())
          and cm.status = 'active'
      )
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('class-materials', 'class-materials', false, 26214400, array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/png', 'image/jpeg', 'text/plain'])
on conflict (id) do nothing;

create policy "Users can upload own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can update own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Anyone can read avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Teachers manage class materials in school folder"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'class-materials'
    and public.is_teacher()
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  )
  with check (
    bucket_id = 'class-materials'
    and public.is_teacher()
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  );

create policy "School members read class materials in school folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'class-materials'
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  );
