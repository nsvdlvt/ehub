-- Migration 0004: Security helper functions, strict multi-tenant RLS, RPCs, and Storage policies
-- EHub Online Examination Platform

-- =============================================================================
-- SECURITY HELPER FUNCTIONS
-- =============================================================================
create or replace function public.current_user_school_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select school_id
  from public.profiles
  where id = auth.uid()
  limit 1;
$$;

create or replace function public.has_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = p_user_id
      and ur.school_id = p.school_id
      and ur.role = p_role
      and ur.is_active = true
      and p.is_active = true
  );
$$;

create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(auth.uid(), 'teacher');
$$;

create or replace function public.is_student()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(auth.uid(), 'student');
$$;

create or replace function public.is_school_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(auth.uid(), 'school_admin')
      or public.has_role(auth.uid(), 'super_admin');
$$;

create or replace function public.is_teacher_of_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and c.school_id = public.current_user_school_id()
      and (
        public.is_school_admin()
        or c.created_by = auth.uid()
        or exists (
          select 1
          from public.teacher_classes tc
          where tc.class_id = c.id
            and tc.school_id = c.school_id
            and tc.teacher_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_teacher_access_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.class_members cm
    join public.teacher_classes tc on tc.class_id = cm.class_id and tc.school_id = cm.school_id
    where cm.student_id = p_student_id
      and cm.school_id = public.current_user_school_id()
      and tc.teacher_id = auth.uid()
  )
  or exists (
    select 1
    from public.assignment_targets at
    join public.assignments a on a.id = at.assignment_id and a.school_id = at.school_id
    where at.student_id = p_student_id
      and a.teacher_id = auth.uid()
      and a.school_id = public.current_user_school_id()
  );
$$;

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
    where a.id = p_assignment_id
      and a.school_id = public.current_user_school_id()
      and a.status in ('published', 'closed')
      and (
        exists (
          select 1
          from public.assignment_targets at
          where at.assignment_id = a.id
            and at.target_type = 'student'
            and at.student_id = auth.uid()
        )
        or exists (
          select 1
          from public.assignment_targets at
          join public.class_members cm
            on cm.class_id = at.class_id
           and cm.school_id = at.school_id
          where at.assignment_id = a.id
            and at.target_type = 'class'
            and cm.student_id = auth.uid()
            and cm.status = 'active'
        )
      )
  );
$$;

create or replace function public.can_student_view_answers_for_version(p_exam_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.exam_attempts ea
    join public.assignments a on a.id = ea.assignment_id
    where ea.exam_version_id = p_exam_version_id
      and ea.student_id = auth.uid()
      and ea.school_id = public.current_user_school_id()
      and ea.status in ('submitted', 'auto_submitted', 'graded')
      and (
        a.results_released = true
        or a.result_visibility = 'immediate_with_answers'
        or (
          a.result_visibility = 'after_deadline_with_answers'
          and a.due_at is not null
          and a.due_at <= now()
        )
      )
  );
$$;

-- =============================================================================
-- ENROLLMENT & ONBOARDING RPC (Prevents self-assigning admin roles or spoofing school_id)
-- =============================================================================
create or replace function public.complete_user_enrollment(
  p_full_name text,
  p_school_code text,
  p_role public.app_role
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_existing_school uuid;
  v_school_id uuid;
  v_invitation record;
  v_class_id uuid;
  v_clean_code text := upper(trim(coalesce(p_school_code, '')));
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_role not in ('teacher', 'student') then
    raise exception 'Self-registration is only permitted for teacher or student roles';
  end if;

  if length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'Full name must be at least 2 characters';
  end if;

  if v_clean_code = '' then
    raise exception 'A valid school join code or invitation code is required';
  end if;

  select email, school_id into v_email, v_existing_school
  from public.profiles
  where id = v_user_id;

  -- Check individual invitation code first
  select * into v_invitation
  from public.school_invitations
  where upper(code) = v_clean_code
    and is_active = true
    and (expires_at is null or expires_at > now())
    and uses_count < max_uses
  limit 1;

  if found then
    if v_invitation.role <> p_role then
      raise exception 'Invitation code is not valid for the selected role';
    end if;
    if v_invitation.email is not null and lower(v_invitation.email) <> lower(coalesce(v_email, '')) then
      raise exception 'Invitation code is restricted to a different email address';
    end if;

    v_school_id := v_invitation.school_id;
    v_class_id := v_invitation.class_id;

    update public.school_invitations
    set uses_count = uses_count + 1
    where id = v_invitation.id;
  else
    -- Fall back to school join code matching the requested role
    if p_role = 'teacher' then
      select id into v_school_id
      from public.schools
      where upper(teacher_join_code) = v_clean_code
        and is_active = true
      limit 1;
    else
      select id into v_school_id
      from public.schools
      where upper(student_join_code) = v_clean_code
        and is_active = true
      limit 1;
    end if;
  end if;

  if v_school_id is null then
    raise exception 'Invalid or expired school / invitation code for the selected role';
  end if;

  if v_existing_school is not null and v_existing_school <> v_school_id then
    raise exception 'Account is already enrolled in another school';
  end if;

  update public.profiles
  set
    school_id = v_school_id,
    full_name = trim(p_full_name),
    onboarding_completed = true
  where id = v_user_id;

  insert into public.user_roles (user_id, school_id, role, is_active)
  values (v_user_id, v_school_id, p_role, true)
  on conflict (user_id, school_id, role) do update set is_active = true;

  if v_class_id is not null and p_role = 'student' then
    insert into public.class_members (school_id, class_id, student_id, status)
    values (v_school_id, v_class_id, v_user_id, 'active')
    on conflict (class_id, student_id) do nothing;
  end if;

  insert into public.audit_logs (school_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    v_school_id,
    v_user_id,
    'user.enrolled',
    'profile',
    v_user_id,
    jsonb_build_object('role', p_role, 'via_invitation', v_invitation.id is not null)
  );

  return jsonb_build_object(
    'school_id', v_school_id,
    'role', p_role,
    'onboarding_completed', true
  );
end;
$$;

-- =============================================================================
-- SANITIZED EXAM QUESTION LOADER FOR ACTIVE STUDENT ATTEMPTS (NEVER EXPOSES KEYS)
-- =============================================================================
create or replace function public.get_attempt_questions_sanitized(p_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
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
  where q.exam_version_id = v_attempt.exam_version_id;

  return v_result;
end;
$$;

-- =============================================================================
-- ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- =============================================================================
alter table public.schools enable row level security;
alter table public.school_invitations enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.school_years enable row level security;
alter table public.grades enable row level security;
alter table public.subjects enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.teacher_classes enable row level security;
alter table public.exams enable row level security;
alter table public.exam_versions enable row level security;
alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_media enable row level security;
alter table public.exam_imports enable row level security;
alter table public.import_pages enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_targets enable row level security;
alter table public.assignment_student_status enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.student_answers enable row level security;
alter table public.grading_records enable row level security;
alter table public.notifications enable row level security;
alter table public.user_notifications enable row level security;
alter table public.audit_logs enable row level security;

-- =============================================================================
-- RLS POLICIES: IDENTITY & SCHOOL
-- =============================================================================
create policy "Users can view their own school"
  on public.schools for select
  using (id = public.current_user_school_id());

create policy "School admins can manage their school"
  on public.schools for update
  using (id = public.current_user_school_id() and public.is_school_admin());

create policy "Teachers and admins can view school invitations"
  on public.school_invitations for select
  using (school_id = public.current_user_school_id() and (public.is_teacher() or public.is_school_admin()));

create policy "Teachers and admins can create student invitations"
  on public.school_invitations for insert
  with check (
    school_id = public.current_user_school_id()
    and (
      public.is_school_admin()
      or (public.is_teacher() and role = 'student')
    )
  );

-- Profiles
create policy "Users can view own profile"
  on public.profiles for select
  using (id = auth.uid());

create policy "Teachers can view profiles of students in their classes and fellow school teachers"
  on public.profiles for select
  using (
    school_id = public.current_user_school_id()
    and (
      public.is_school_admin()
      or (
        public.is_teacher()
        and (
          public.can_teacher_access_student(id)
          or public.has_role(id, 'teacher')
        )
      )
    )
  );

create policy "Users can update safe fields of own profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and school_id is not distinct from (select p.school_id from public.profiles p where p.id = auth.uid())
    and is_active is not distinct from (select p.is_active from public.profiles p where p.id = auth.uid())
  );

-- User roles
create policy "Users can view own roles"
  on public.user_roles for select
  using (user_id = auth.uid());

create policy "School admins can manage school roles"
  on public.user_roles for all
  using (school_id = public.current_user_school_id() and public.is_school_admin())
  with check (school_id = public.current_user_school_id() and public.is_school_admin());

-- School years, grades, subjects (school-scoped read for all school members)
create policy "School members can view school years"
  on public.school_years for select
  using (school_id = public.current_user_school_id());

create policy "School admins can manage school years"
  on public.school_years for all
  using (school_id = public.current_user_school_id() and public.is_school_admin())
  with check (school_id = public.current_user_school_id() and public.is_school_admin());

create policy "School members can view grades"
  on public.grades for select
  using (school_id = public.current_user_school_id());

create policy "School admins can manage grades"
  on public.grades for all
  using (school_id = public.current_user_school_id() and public.is_school_admin())
  with check (school_id = public.current_user_school_id() and public.is_school_admin());

create policy "School members can view subjects"
  on public.subjects for select
  using (school_id = public.current_user_school_id());

create policy "Teachers and admins can manage subjects"
  on public.subjects for insert
  with check (school_id = public.current_user_school_id() and (public.is_teacher() or public.is_school_admin()));

-- Classes
create policy "Teachers can view their classes and admins view all school classes"
  on public.classes for select
  using (
    school_id = public.current_user_school_id()
    and (
      public.is_teacher_of_class(id)
      or exists (
        select 1 from public.class_members cm
        where cm.class_id = classes.id
          and cm.student_id = auth.uid()
          and cm.status = 'active'
      )
    )
  );

create policy "Teachers can create classes in their school"
  on public.classes for insert
  with check (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
    and created_by = auth.uid()
  );

create policy "Teachers can update their assigned or created classes"
  on public.classes for update
  using (school_id = public.current_user_school_id() and public.is_teacher_of_class(id))
  with check (school_id = public.current_user_school_id());

-- Class members
create policy "Students can view own memberships; teachers view their class memberships"
  on public.class_members for select
  using (
    school_id = public.current_user_school_id()
    and (
      student_id = auth.uid()
      or public.is_teacher_of_class(class_id)
    )
  );

create policy "Teachers can manage members of their classes"
  on public.class_members for all
  using (school_id = public.current_user_school_id() and public.is_teacher_of_class(class_id))
  with check (school_id = public.current_user_school_id() and public.is_teacher_of_class(class_id));

-- Teacher classes
create policy "Teachers can view own teacher_classes; admins view all"
  on public.teacher_classes for select
  using (
    school_id = public.current_user_school_id()
    and (teacher_id = auth.uid() or public.is_school_admin())
  );

create policy "Teachers can attach themselves to classes they created"
  on public.teacher_classes for insert
  with check (
    school_id = public.current_user_school_id()
    and (
      public.is_school_admin()
      or (
        public.is_teacher()
        and teacher_id = auth.uid()
        and exists (
          select 1 from public.classes c
          where c.id = class_id and c.school_id = school_id and c.created_by = auth.uid()
        )
      )
    )
  );

-- =============================================================================
-- RLS POLICIES: EXAMS, VERSIONS, QUESTIONS, OPTIONS, MEDIA, IMPORTS
-- =============================================================================
create policy "Teachers can view own exams; admins view school exams"
  on public.exams for select
  using (
    school_id = public.current_user_school_id()
    and (owner_id = auth.uid() or public.is_school_admin())
  );

create policy "Teachers can create exams in their school"
  on public.exams for insert
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher()
    and owner_id = auth.uid()
  );

create policy "Teachers can update own exams"
  on public.exams for update
  using (school_id = public.current_user_school_id() and (owner_id = auth.uid() or public.is_school_admin()))
  with check (school_id = public.current_user_school_id());

create policy "Teachers can delete own draft exams"
  on public.exams for delete
  using (
    school_id = public.current_user_school_id()
    and owner_id = auth.uid()
    and status = 'draft'
  );

create policy "Teachers can manage own exam versions"
  on public.exam_versions for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exams e
      where e.id = exam_versions.exam_id
        and e.school_id = exam_versions.school_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exams e
      where e.id = exam_versions.exam_id
        and e.school_id = exam_versions.school_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  );

-- Questions: Teachers manage their exam questions; students can select ONLY after answer release
create policy "Teachers can manage questions of own exams"
  on public.questions for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exams e
      where e.id = questions.exam_id
        and e.school_id = questions.school_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exams e
      where e.id = questions.exam_id
        and e.school_id = questions.school_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  );

create policy "Students can view questions with keys only after answers are released"
  on public.questions for select
  using (
    school_id = public.current_user_school_id()
    and public.can_student_view_answers_for_version(exam_version_id)
  );

-- Question options: Teachers manage; students can select ONLY after answer release
create policy "Teachers can manage question options of own exams"
  on public.question_options for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      join public.exams e on e.id = q.exam_id
      where q.id = question_options.question_id
        and e.school_id = question_options.school_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      join public.exams e on e.id = q.exam_id
      where q.id = question_options.question_id
        and e.school_id = question_options.school_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  );

create policy "Students can view question options with is_correct only after answers are released"
  on public.question_options for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      where q.id = question_options.question_id
        and public.can_student_view_answers_for_version(q.exam_version_id)
    )
  );

create policy "Teachers manage question media; students view media on assigned attempts"
  on public.question_media for select
  using (
    school_id = public.current_user_school_id()
    and (
      exists (
        select 1 from public.questions q
        join public.exams e on e.id = q.exam_id
        where q.id = question_media.question_id
          and (e.owner_id = auth.uid() or public.is_school_admin())
      )
      or exists (
        select 1 from public.questions q
        join public.exam_attempts ea on ea.exam_version_id = q.exam_version_id
        where q.id = question_media.question_id
          and ea.student_id = auth.uid()
      )
    )
  );

create policy "Teachers can insert/delete question media for own exams"
  on public.question_media for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      join public.exams e on e.id = q.exam_id
      where q.id = question_media.question_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.questions q
      join public.exams e on e.id = q.exam_id
      where q.id = question_media.question_id
        and (e.owner_id = auth.uid() or public.is_school_admin())
    )
  );

-- Exam imports
create policy "Teachers manage their own exam imports"
  on public.exam_imports for all
  using (school_id = public.current_user_school_id() and (uploaded_by = auth.uid() or public.is_school_admin()))
  with check (school_id = public.current_user_school_id() and uploaded_by = auth.uid() and public.is_teacher());

create policy "Teachers manage their own import pages"
  on public.import_pages for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exam_imports ei
      where ei.id = import_pages.import_id
        and (ei.uploaded_by = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exam_imports ei
      where ei.id = import_pages.import_id
        and (ei.uploaded_by = auth.uid() or public.is_school_admin())
    )
  );

-- =============================================================================
-- RLS POLICIES: ASSIGNMENTS, ATTEMPTS, ANSWERS, GRADING
-- =============================================================================
create policy "Teachers manage own assignments; students view assigned"
  on public.assignments for select
  using (
    school_id = public.current_user_school_id()
    and (
      teacher_id = auth.uid()
      or public.is_school_admin()
      or public.can_student_access_assignment(id)
    )
  );

create policy "Teachers can create assignments for own exams"
  on public.assignments for insert
  with check (
    school_id = public.current_user_school_id()
    and public.is_teacher()
    and teacher_id = auth.uid()
    and exists (
      select 1 from public.exams e
      where e.id = assignments.exam_id
        and e.school_id = assignments.school_id
        and e.owner_id = auth.uid()
    )
  );

create policy "Teachers can update own assignments"
  on public.assignments for update
  using (school_id = public.current_user_school_id() and (teacher_id = auth.uid() or public.is_school_admin()))
  with check (school_id = public.current_user_school_id());

create policy "Teachers can delete draft assignments"
  on public.assignments for delete
  using (school_id = public.current_user_school_id() and teacher_id = auth.uid() and status = 'draft');

create policy "Teachers manage assignment targets for own assignments"
  on public.assignment_targets for all
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_targets.assignment_id
        and (a.teacher_id = auth.uid() or public.is_school_admin())
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_targets.assignment_id
        and (a.teacher_id = auth.uid() or public.is_school_admin())
    )
    and (
      (target_type = 'class' and public.is_teacher_of_class(class_id))
      or (target_type = 'student' and (public.can_teacher_access_student(student_id) or public.is_school_admin()))
    )
  );

create policy "Students can view assignment targets for accessible assignments"
  on public.assignment_targets for select
  using (
    school_id = public.current_user_school_id()
    and public.can_student_access_assignment(assignment_id)
  );

create policy "Students view own assignment status; teachers view for their assignments"
  on public.assignment_student_status for select
  using (
    school_id = public.current_user_school_id()
    and (
      student_id = auth.uid()
      or exists (
        select 1 from public.assignments a
        where a.id = assignment_student_status.assignment_id
          and (a.teacher_id = auth.uid() or public.is_school_admin())
      )
    )
  );

-- Exam attempts
create policy "Students view own attempts; teachers view attempts on their assignments"
  on public.exam_attempts for select
  using (
    school_id = public.current_user_school_id()
    and (
      student_id = auth.uid()
      or exists (
        select 1 from public.assignments a
        where a.id = exam_attempts.assignment_id
          and (a.teacher_id = auth.uid() or public.is_school_admin())
      )
    )
  );

create policy "Students can create attempts for accessible assignments"
  on public.exam_attempts for insert
  with check (
    school_id = public.current_user_school_id()
    and student_id = auth.uid()
    and public.is_student()
    and public.can_student_access_assignment(assignment_id)
  );

create policy "Students update own active attempts; teachers update attempts for grading"
  on public.exam_attempts for update
  using (
    school_id = public.current_user_school_id()
    and (
      (student_id = auth.uid() and status = 'in_progress')
      or exists (
        select 1 from public.assignments a
        where a.id = exam_attempts.assignment_id
          and (a.teacher_id = auth.uid() or public.is_school_admin())
      )
    )
  )
  with check (school_id = public.current_user_school_id());

-- Student answers
create policy "Students view own answers; teachers view answers on their assignments"
  on public.student_answers for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exam_attempts ea
      left join public.assignments a on a.id = ea.assignment_id
      where ea.id = student_answers.attempt_id
        and (
          ea.student_id = auth.uid()
          or a.teacher_id = auth.uid()
          or public.is_school_admin()
        )
    )
  );

create policy "Students can insert answers only while own attempt is in_progress"
  on public.student_answers for insert
  with check (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exam_attempts ea
      where ea.id = student_answers.attempt_id
        and ea.student_id = auth.uid()
        and ea.status = 'in_progress'
    )
  );

create policy "Students update own active answers; teachers grade answers on their assignments"
  on public.student_answers for update
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exam_attempts ea
      left join public.assignments a on a.id = ea.assignment_id
      where ea.id = student_answers.attempt_id
        and (
          (ea.student_id = auth.uid() and ea.status = 'in_progress')
          or a.teacher_id = auth.uid()
          or public.is_school_admin()
        )
    )
  )
  with check (school_id = public.current_user_school_id());

-- Grading records
create policy "Teachers manage grading records for their assignments; students view released records"
  on public.grading_records for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.exam_attempts ea
      join public.assignments a on a.id = ea.assignment_id
      where ea.id = grading_records.attempt_id
        and (
          a.teacher_id = auth.uid()
          or public.is_school_admin()
          or (ea.student_id = auth.uid() and (a.results_released = true or a.result_visibility in ('immediate_score_only', 'immediate_with_answers')))
        )
    )
  );

create policy "Teachers can insert grading records for their assignments"
  on public.grading_records for insert
  with check (
    school_id = public.current_user_school_id()
    and grader_id = auth.uid()
    and exists (
      select 1 from public.exam_attempts ea
      join public.assignments a on a.id = ea.assignment_id
      where ea.id = grading_records.attempt_id
        and (a.teacher_id = auth.uid() or public.is_school_admin())
    )
  );

-- =============================================================================
-- RLS POLICIES: SYSTEM TABLES
-- =============================================================================
create policy "Users view notifications targeted to them"
  on public.notifications for select
  using (
    school_id = public.current_user_school_id()
    and exists (
      select 1 from public.user_notifications un
      where un.notification_id = notifications.id
        and un.user_id = auth.uid()
    )
  );

create policy "Users manage their own user_notifications"
  on public.user_notifications for select
  using (user_id = auth.uid());

create policy "Users can mark own notifications read"
  on public.user_notifications for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "School admins view school audit logs; actors view own logs"
  on public.audit_logs for select
  using (
    school_id = public.current_user_school_id()
    and (public.is_school_admin() or actor_id = auth.uid())
  );

-- =============================================================================
-- STORAGE BUCKETS & POLICIES
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('question-media', 'question-media', false, 20971520, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/wav', 'audio/ogg', 'application/pdf']),
  ('exam-imports', 'exam-imports', false, 52428800, array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg']),
  ('student-submissions', 'student-submissions', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

create policy "Teachers can upload question media in their school folder"
  on storage.objects for insert
  with check (
    bucket_id = 'question-media'
    and public.is_teacher()
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  );

create policy "School members can read question media in their school folder"
  on storage.objects for select
  using (
    bucket_id = 'question-media'
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  );

create policy "Teachers can manage exam imports in their school folder"
  on storage.objects for all
  using (
    bucket_id = 'exam-imports'
    and public.is_teacher()
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  )
  with check (
    bucket_id = 'exam-imports'
    and public.is_teacher()
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
  );

create policy "Students can upload submissions to their own school/user folder"
  on storage.objects for insert
  with check (
    bucket_id = 'student-submissions'
    and public.is_student()
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "Students read own submissions; teachers read school submissions"
  on storage.objects for select
  using (
    bucket_id = 'student-submissions'
    and (storage.foldername(name))[1] = public.current_user_school_id()::text
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or public.is_teacher()
      or public.is_school_admin()
    )
  );
