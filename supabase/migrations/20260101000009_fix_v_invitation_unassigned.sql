-- Migration 0009: Fix unassigned record "v_invitation" in complete_user_enrollment
-- when self-service enrollment is performed without an invitation/school code.

create or replace function public.complete_user_enrollment(
  p_full_name text,
  p_school_code text default null,
  p_role public.app_role default 'student'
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
  v_invitation public.school_invitations%rowtype;
  v_via_invitation boolean := false;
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

  select email, school_id into v_email, v_existing_school
  from public.profiles
  where id = v_user_id;

  if v_clean_code <> '' then
    -- Optional invitation code lookup if provided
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

      v_via_invitation := true;
      v_school_id := v_invitation.school_id;
      v_class_id := v_invitation.class_id;

      update public.school_invitations
      set uses_count = uses_count + 1
      where id = v_invitation.id;
    else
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
  else
    -- No school code required: use existing school or assign default active school
    if v_existing_school is not null then
      v_school_id := v_existing_school;
    else
      select id into v_school_id
      from public.schools
      where is_active = true
      order by created_at asc
      limit 1;
    end if;

    if v_school_id is null then
      raise exception 'No active school tenant configured in database';
    end if;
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
    jsonb_build_object('role', p_role, 'via_invitation', v_via_invitation)
  );

  return jsonb_build_object(
    'school_id', v_school_id,
    'role', p_role,
    'onboarding_completed', true
  );
end;
$$;

revoke execute on function public.complete_user_enrollment(text, text, public.app_role) from public, anon;
grant execute on function public.complete_user_enrollment(text, text, public.app_role) to authenticated;
