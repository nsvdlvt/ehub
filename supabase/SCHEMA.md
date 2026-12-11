# EHub Database Schema & Security Architecture

## Overview
The database is designed as a multi-tenant relational PostgreSQL schema managed via Supabase migrations in `supabase/migrations/`. Every domain entity is scoped to `school_id` with composite foreign keys `(entity_id, school_id)` to enforce tenant integrity at the database level as well as through Row Level Security (RLS).

## Migration Files
1. `20260101000001_extensions_and_enums.sql` — Enables `pgcrypto`, defines PostgreSQL enums (`app_role`, `exam_status`, `question_type`, `difficulty_level`, `import_status`, `assignment_status`, `result_visibility_mode`, `attempt_status`), and creates `public.set_updated_at()`.
2. `20260101000002_identity_and_school_tables.sql` — Identity & School tables (`schools`, `school_invitations`, `profiles`, `user_roles`, `school_years`, `grades`, `subjects`, `classes`, `class_members`, `teacher_classes`) plus the `on_auth_user_created` profile bootstrap trigger.
3. `20260101000003_exam_import_assignment_submission_tables.sql` — Exam, Import, Assignment, Submission, and System tables (`exams`, `exam_versions`, `questions`, `question_options`, `question_media`, `exam_imports`, `import_pages`, `assignments`, `assignment_targets`, `assignment_student_status`, `exam_attempts`, `student_answers`, `grading_records`, `notifications`, `user_notifications`, `audit_logs`) plus `prevent_locked_version_mutation()` trigger.
4. `20260101000004_rls_and_security_functions.sql` — Security helper functions, `complete_user_enrollment()` RPC, `get_attempt_questions_sanitized()` RPC, RLS policies for all 26 tables, and Storage buckets (`question-media`, `exam-imports`, `student-submissions`).

## Key Architectural Guarantees
- **Immutable Exam Versions**: Assignments reference `exam_version_id`. Once an `exam_version` is locked (`is_locked = true`), the trigger `prevent_locked_version_mutation()` rejects any `INSERT/UPDATE/DELETE` on its `questions`, `question_options`, and `question_media`. Editing creates a new version.
- **Zero Answer Key Exposure**: Students cannot `SELECT` `questions` or `question_options` directly until `can_student_view_answers_for_version(exam_version_id)` returns `true`. Active attempts load sanitized payloads via `get_attempt_questions_sanitized(attempt_id)` and server-side API routes that omit `is_correct`, `answer_key`, and `explanation_json`.
- **Admin-Ready Multi-Role Model**: `user_roles` supports `teacher`, `student`, `school_admin`, and `super_admin`. `complete_user_enrollment()` explicitly restricts self-service onboarding to `teacher` and `student` validated against `schools` join codes or `school_invitations`.
