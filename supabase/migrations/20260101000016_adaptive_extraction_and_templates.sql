-- Migration 0016: Adaptive Document Extraction Engine metadata & optional reusable templates
-- Safe additive migration (non-destructive)

create table if not exists public.extraction_templates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text,
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_extraction_templates_owner
  on public.extraction_templates(owner_id, updated_at desc);

create table if not exists public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  draft_id uuid not null references public.assignment_drafts(id) on delete cascade,
  source_file_id text,
  extraction_method text not null default 'automatic'
    check (extraction_method in ('automatic', 'template')),
  template_id uuid references public.extraction_templates(id) on delete set null,
  status text not null default 'completed'
    check (status in ('completed', 'partial', 'needs_review', 'failed')),
  provider_name text,
  extracted_at timestamptz not null default now(),
  validation_summary jsonb not null default '{}'::jsonb,
  document_outline jsonb not null default '[]'::jsonb
);

create index if not exists idx_document_extractions_draft
  on public.document_extractions(draft_id, extracted_at desc);

create table if not exists public.extracted_components (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  extraction_id uuid not null references public.document_extractions(id) on delete cascade,
  component_type text not null
    check (component_type in ('section', 'reading_group', 'question', 'option_set', 'supplementary', 'unclassified')),
  target_id text,
  source_page integer,
  source_location jsonb not null default '{}'::jsonb,
  confidence text not null default 'medium'
    check (confidence in ('high', 'medium', 'low')),
  review_status text not null default 'auto_extracted'
    check (review_status in ('auto_extracted', 'needs_review', 'confirmed', 'ignored')),
  raw_text text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_extracted_components_extraction
  on public.extracted_components(extraction_id, component_type);

alter table public.extraction_templates enable row level security;
alter table public.document_extractions enable row level security;
alter table public.extracted_components enable row level security;

drop policy if exists "Teachers manage own extraction templates" on public.extraction_templates;
create policy "Teachers manage own extraction templates"
  on public.extraction_templates
  for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and owner_id = auth.uid()
    and (public.is_teacher() or public.is_school_admin())
  )
  with check (
    school_id = public.current_user_school_id()
    and owner_id = auth.uid()
    and (public.is_teacher() or public.is_school_admin())
  );

drop policy if exists "Teachers manage class draft document extractions" on public.document_extractions;
create policy "Teachers manage class draft document extractions"
  on public.document_extractions
  for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
    and exists (
      select 1
      from public.assignment_drafts d
      where d.id = document_extractions.draft_id
        and (d.teacher_id = auth.uid() or public.is_teacher_of_class(d.class_id))
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
    and exists (
      select 1
      from public.assignment_drafts d
      where d.id = document_extractions.draft_id
        and (d.teacher_id = auth.uid() or public.is_teacher_of_class(d.class_id))
    )
  );

drop policy if exists "Teachers manage class draft extracted components" on public.extracted_components;
create policy "Teachers manage class draft extracted components"
  on public.extracted_components
  for all
  to authenticated
  using (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
    and exists (
      select 1
      from public.document_extractions de
      join public.assignment_drafts d on d.id = de.draft_id
      where de.id = extracted_components.extraction_id
        and (d.teacher_id = auth.uid() or public.is_teacher_of_class(d.class_id))
    )
  )
  with check (
    school_id = public.current_user_school_id()
    and (public.is_teacher() or public.is_school_admin())
    and exists (
      select 1
      from public.document_extractions de
      join public.assignment_drafts d on d.id = de.draft_id
      where de.id = extracted_components.extraction_id
        and (d.teacher_id = auth.uid() or public.is_teacher_of_class(d.class_id))
    )
  );
