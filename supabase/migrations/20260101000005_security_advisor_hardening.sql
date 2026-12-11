-- Migration 0005: Security advisor hardening
-- Fixes mutable search_path on trigger functions and revokes unnecessary anon/public RPC execution.

alter function public.set_updated_at() set search_path = public;
alter function public.prevent_locked_version_mutation() set search_path = public;

-- Revoke anon & public direct RPC execution on SECURITY DEFINER functions
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;

revoke execute on function public.current_user_school_id() from public, anon;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.is_teacher() from public, anon;
revoke execute on function public.is_student() from public, anon;
revoke execute on function public.is_school_admin() from public, anon;
revoke execute on function public.is_teacher_of_class(uuid) from public, anon;
revoke execute on function public.can_teacher_access_student(uuid) from public, anon;
revoke execute on function public.can_student_access_assignment(uuid) from public, anon;
revoke execute on function public.can_student_view_answers_for_version(uuid) from public, anon;
revoke execute on function public.complete_user_enrollment(text, text, public.app_role) from public, anon;
revoke execute on function public.get_attempt_questions_sanitized(uuid) from public, anon;
