-- Seed Data for Local & Staging Development
-- EHub Online Examination Platform
-- Run after applying migrations 0001 through 0004.

-- 1. Schools (Two tenants for multi-school isolation verification)
insert into public.schools (id, name, slug, code, teacher_join_code, student_join_code, domain, timezone)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'EHub Horizon High School',
    'ehub-horizon',
    'EHUB01',
    'EHUB-TCH-2026',
    'EHUB-STU-2026',
    'horizon.ehub.edu',
    'Asia/Ho_Chi_Minh'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Northview STEM Academy',
    'northview-stem',
    'NVSTEM',
    'NV-TCH-2026',
    'NV-STU-2026',
    'northview.ehub.edu',
    'UTC'
  )
on conflict (id) do nothing;

-- 2. School Years
insert into public.school_years (id, school_id, name, starts_on, ends_on, is_current)
values
  ('31111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', '2025-2026', '2025-09-01', '2026-06-30', false),
  ('31111111-1111-4111-8111-111111111112', '11111111-1111-4111-8111-111111111111', '2026-2027', '2026-09-01', '2027-06-30', true),
  ('32222222-2222-4222-8222-222222222221', '22222222-2222-4222-8222-222222222222', '2026-2027', '2026-09-01', '2027-06-30', true)
on conflict (id) do nothing;

-- 3. Grades
insert into public.grades (id, school_id, name, level_order)
values
  ('41111111-1111-4111-8111-111111111110', '11111111-1111-4111-8111-111111111111', 'Grade 10', 10),
  ('41111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'Grade 11', 11),
  ('41111111-1111-4111-8111-111111111112', '11111111-1111-4111-8111-111111111111', 'Grade 12', 12),
  ('42222222-2222-4222-8222-222222222210', '22222222-2222-4222-8222-222222222222', 'Grade 10', 10),
  ('42222222-2222-4222-8222-222222222211', '22222222-2222-4222-8222-222222222222', 'Grade 11', 11)
on conflict (id) do nothing;

-- 4. Subjects
insert into public.subjects (id, school_id, code, name, description, color)
values
  ('51111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 'MATH', 'Mathematics', 'Algebra, Calculus, Geometry & Probability', '#2563eb'),
  ('51111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', 'PHYS', 'Physics', 'Mechanics, Thermodynamics & Electromagnetism', '#7c3aed'),
  ('51111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', 'CHEM', 'Chemistry', 'Organic, Inorganic & Physical Chemistry', '#0d9488'),
  ('51111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', 'ENG', 'English', 'Reading Comprehension, Grammar & Essay Writing', '#ea580c'),
  ('51111111-1111-4111-8111-111111111105', '11111111-1111-4111-8111-111111111111', 'CS', 'Computer Science', 'Algorithms, Data Structures & Systems', '#4f46e5'),
  ('52222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222222', 'MATH', 'Mathematics', 'STEM Mathematics', '#2563eb')
on conflict (id) do nothing;

-- 5. Sample Classes (unassigned until teachers register, or created by teachers in UI)
insert into public.classes (id, school_id, school_year_id, grade_id, name, code, description, room)
values
  (
    '61111111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111111',
    '31111111-1111-4111-8111-111111111112',
    '41111111-1111-4111-8111-111111111112',
    '12A1 - STEM Honors',
    '12A1-2627',
    'Senior STEM Honors cohort for Mathematics & Physics',
    'Room B-301'
  ),
  (
    '61111111-1111-4111-8111-111111111102',
    '11111111-1111-4111-8111-111111111111',
    '31111111-1111-4111-8111-111111111112',
    '41111111-1111-4111-8111-111111111111',
    '11B2 - General Science',
    '11B2-2627',
    'Grade 11 General Science section',
    'Room A-204'
  )
on conflict (id) do nothing;

-- 6. Sample School Invitations (multi-use demo codes linked to classes)
insert into public.school_invitations (id, school_id, code, role, class_id, max_uses, is_active)
values
  ('71111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 'INV-12A1-STU', 'student', '61111111-1111-4111-8111-111111111101', 100, true),
  ('71111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', 'INV-HORIZON-TCH', 'teacher', null, 50, true)
on conflict (id) do nothing;
