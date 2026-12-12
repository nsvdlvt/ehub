alter table public.assignments add column if not exists group_shuffle jsonb;

alter table public.questions alter column points type numeric(16, 10);

alter table public.assignment_files
  add column if not exists audio_order integer,
  add column if not exists reading_group_id uuid references public.reading_groups(id) on delete set null;
