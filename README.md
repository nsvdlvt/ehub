# EHub — Online Examination & Assignment Platform

EHub is a multi-tenant, school-scoped online examination and assignment management platform built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL, Auth, Storage, Realtime)**, **Tiptap**, **KaTeX**, **Recharts**, and **@dnd-kit**.

---

## Architecture & Project Structure

```text
src/
  app/
    (public)/                # Public SaaS landing page (/)
    (auth)/                  # /login, /register, /forgot-password, /reset-password, /onboarding, /auth/*
    (teacher)/teacher/       # Teacher dashboard, classes, exams, import, assignments, grading, results
    (student)/student/       # Student dashboard, assignments, results, history
    (student-exam)/student/  # Distraction-minimized exam runner (/student/exam/[attemptId])
    profile/                 # Authenticated profile settings
    api/                     # Server-side route handlers (auth, teacher, student, grading, imports)
  components/
    ui/                      # Reusable shadcn/ui-style primitives
    shared/                  # AppSidebar, AppHeader, DataTable, FileUploader, NotificationCenter, etc.
    auth/                    # AuthShell, GoogleSignInButton, ProfileFormClient
    landing/                 # Modern education SaaS landing page
    teacher/                 # Teacher workspace client views
    student/                 # Student workspace helpers
    exam/                    # ExamRunnerClient, ExamQuestion, QuestionNavigator, CountdownTimer
    question/                # RichTextEditor (Tiptap + KaTeX) & QuestionEditorClient (@dnd-kit)
    grading/                 # GradingDetailClient & AnalyticsClient (Recharts + CSV export)
  features/
    grading/                 # Server-side objective auto-grader & result visibility policy helpers
    submissions/             # Attempt finalization & server grading orchestrator
    imports/                 # DocumentImportProvider (DOCX parser + external OCR hook / fallback)
    analytics/               # Assignment summary & distribution metrics
  lib/
    supabase/                # Browser, Server, Admin (server-only), and Proxy clients
    auth/                    # Cached server session & profile/role loader
    permissions/             # RBAC guards (hasRole, canAccessClass, canManageExam, canAccessAssignment)
    validations/             # Zod schemas
  tests/                     # Vitest unit tests
supabase/
  migrations/                # Ordered SQL migrations (schema, constraints, triggers, RLS, storage)
  seed.sql                   # Development seed data (2 schools, years, grades, subjects, classes, invites)
  SCHEMA.md                  # Schema & security documentation
```

---

## Quick Start & Setup Instructions

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and populate your Supabase project credentials:
```bash
cp .env.example .env.local
```

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anonymous key (protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Used strictly on the server for grading, visibility-gated queries, and enrollment checks |
| `NEXT_PUBLIC_APP_URL` | Public | Canonical app URL (e.g. `http://localhost:3000`) |
| `GOOGLE_CLIENT_ID` | Server/Dashboard | Google OAuth Client ID (configured in Supabase Auth) |
| `GOOGLE_CLIENT_SECRET` | Server/Dashboard | Google OAuth Client Secret (configured in Supabase Auth) |
| `OCR_API_KEY` | Server-only (Optional) | External OCR provider key for PDF/image extraction |
| `AI_API_KEY` | Server-only (Optional) | Optional AI parsing provider key |

### 3. Apply Database Migrations & Seed Data
Run the SQL files in `supabase/migrations/` in chronological order in your Supabase SQL Editor (or via `supabase db push` if using the Supabase CLI):
1. `supabase/migrations/20260101000001_extensions_and_enums.sql`
2. `supabase/migrations/20260101000002_identity_and_school_tables.sql`
3. `supabase/migrations/20260101000003_exam_import_assignment_submission_tables.sql`
4. `supabase/migrations/20260101000004_rls_and_security_functions.sql`
5. `supabase/migrations/20260101000005_security_advisor_hardening.sql`
6. `supabase/seed.sql` (adds two sample schools, school years, grades, subjects, classes, and join codes)

#### Seeded Join Codes for Local Testing
- **EHub Horizon High School**:
  - Teacher join code: `EHUB-TCH-2026` (or `INV-HORIZON-TCH`)
  - Student join code: `EHUB-STU-2026` (or class-linked `INV-12A1-STU`)
- **Northview STEM Academy** (for multi-tenant isolation testing):
  - Teacher join code: `NV-TCH-2026`
  - Student join code: `NV-STU-2026`

### 4. Google OAuth Setup Instructions
1. Go to [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Credentials** and create an **OAuth 2.0 Client ID** (Web application).
2. Add your Supabase callback URL (`https://<your-project-ref>.supabase.co/auth/v1/callback`) to **Authorized redirect URIs**.
3. In **Supabase Dashboard → Authentication → Providers → Google**, enable Google and paste your `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Under **Supabase Dashboard → Authentication → URL Configuration**, add:
   - Site URL: `http://localhost:3000` (or your production domain)
   - Redirect URL: `http://localhost:3000/auth/callback`
5. Note: Signing in with Google does **not** automatically grant teacher or student permissions. First-time OAuth users are routed to `/onboarding` to verify their school join code or invitation code.

### 5. Configure Authentication Email Codes

Keep email confirmations enabled. If the project uses the Send Email Hook, deploy the updated `supabase/functions/send-email` Edge Function and keep it connected to the hook. The function sends codes for sign-up, recovery, email sign-in, invitations, email changes, and reauthentication.

If the project uses Supabase email templates, use the HTML in `supabase/templates/confirm-signup.html` and `supabase/templates/reset-password.html` for Confirm signup and Reset password. For Invite user, Magic link, Change email address, and Reauthentication, set each template body to display `{{ .Token }}` and remove the confirmation link. Direct recipients of invitations, sign-in codes, and email change codes to `{{ .SiteURL }}/auth/confirm` to enter their code. Direct recipients of security codes back to the password form that requested the code.

### 6. Run the Development Server & Tests
```bash
npm run dev
npm test
npm run typecheck
npm run build
```

---

## Implemented Features
- **Multi-Tenant PostgreSQL Schema & Strict RLS**: All 26 tables (`profiles`, `user_roles`, `schools`, `school_invitations`, `school_years`, `grades`, `classes`, `class_members`, `subjects`, `teacher_classes`, `exams`, `exam_versions`, `questions`, `question_options`, `question_media`, `exam_imports`, `import_pages`, `assignments`, `assignment_targets`, `assignment_student_status`, `exam_attempts`, `student_answers`, `grading_records`, `notifications`, `user_notifications`, `audit_logs`) plus Storage buckets (`question-media`, `exam-imports`, `student-submissions`).
- **Authentication & RBAC**: Email/password login & registration with school/invitation code validation, Google OAuth callback & `/onboarding`, forgot/reset password, email confirmation handler, profile editing, `src/proxy.ts` route protection, and server-side RBAC helpers.
- **Public Landing Page (`/`)**: Responsive SaaS landing page with navigation, hero dashboard preview, features, 4-step workflow, teacher/student benefits, and dark/light theme support.
- **Teacher Workspace (`/teacher/*`)**:
  - Dashboard metrics, recent submissions, upcoming exams, and audit activity log.
  - Class management (`/teacher/classes`, `/teacher/classes/[id]`) with year/grade filters, student search, email enrollment, class invite generation, and class exam history.
  - Exam & Question Editor (`/teacher/exams`, `/teacher/exams/create`, `/teacher/exams/[id]/edit`, `/teacher/exams/[id]/preview`) with Tiptap rich text, tables, KaTeX math formulas, image/audio Storage uploads, drag-and-drop question ordering (`@dnd-kit`), all 9 question types, duplication, draft deletion, and automatic immutable versioning when locked.
  - Document Import (`/teacher/exams/import`) with Supabase Storage upload, structured `.docx` parsing, and clean OCR provider interface with honest manual review fallback.
  - Assignments (`/teacher/assignments`, `/teacher/assignments/create`, `/teacher/assignments/[id]`) targeting classes/students, scheduling, attempt limits, result visibility modes, and Realtime student notifications.
  - Grading & Analytics (`/teacher/grading`, `/teacher/grading/[id]`, `/teacher/results/[id]`) with automatic objective grading, manual essay/file grading, score adjustments, audit history, Recharts charts, and CSV export.
- **Student Workspace (`/student/*`)**:
  - Student dashboard, assignment list & detail view, distraction-minimized exam runner (`/student/exam/[attemptId]`) with countdown timer, question navigator, review flags, debounced + offline-resilient autosave, reload recovery, and server-enforced deadline & submission.
  - Results & history (`/student/results`, `/student/results/[attemptId]`, `/student/history`) enforcing `result_visibility` and never exposing `question_options.is_correct` or `questions.answer_key` prematurely.

## Features Requiring External Configuration / API Credentials
- **Supabase Project (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)**: Required for live database persistence, authentication, Realtime, and Storage uploads.
- **Google OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)**: Required in Supabase Auth Provider settings before Google Sign-In can complete end-to-end.
- **External PDF/Image OCR (`OCR_API_KEY`, `AI_API_KEY`)**: `.docx` text extraction works out-of-the-box on the server through the Word document XML. PDF and image OCR require configuring an external OCR endpoint in `src/features/imports/ocr-provider.ts` with `OCR_API_KEY`; without it, the platform honestly falls back to manual review using the stored document.

### Document extraction highlights

| Word background color | EHub automatic detection |
| --- | --- |
| Blue within an answer option | Correct answer |
| Yellow below the answer options | Start of the explanation |

The explanation can continue across uncolored blocks until the next question, shared passage, or section. Check the teacher preview for missing or conflicting marks. A text-only PDF or TXT import requires manual verification of the original highlight colors. Stored custom templates retain their configured colors and can explicitly opt into font colors. This convention applies when extracting a document and does not change previously confirmed assignments.
