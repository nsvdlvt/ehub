alter table public.assignments
  add column if not exists folder_name text
  check (folder_name is null or char_length(btrim(folder_name)) between 1 and 80);
