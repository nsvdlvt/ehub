-- Migration 0001: Extensions, custom types, and common trigger helpers
-- EHub Online Examination Platform

create extension if not exists "pgcrypto";

-- Role definitions (teacher and student active; school_admin and super_admin reserved for future workspace)
do $$ begin
  create type public.app_role as enum ('teacher', 'student', 'school_admin', 'super_admin');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.exam_status as enum ('draft', 'published', 'archived');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.question_type as enum (
    'single_choice',
    'multiple_choice',
    'true_false',
    'fill_in_blank',
    'short_answer',
    'matching',
    'ordering',
    'essay',
    'file_upload'
  );
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.difficulty_level as enum ('easy', 'medium', 'hard', 'expert');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.import_status as enum ('uploaded', 'processing', 'review_pending', 'completed', 'failed');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.assignment_status as enum ('draft', 'published', 'closed', 'archived');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.result_visibility_mode as enum (
    'immediate_score_only',
    'immediate_with_answers',
    'after_deadline_score_only',
    'after_deadline_with_answers',
    'manual_release'
  );
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.attempt_status as enum ('in_progress', 'submitted', 'auto_submitted', 'graded');
exception
  when duplicate_object then null;
end $$;

-- Generic updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
