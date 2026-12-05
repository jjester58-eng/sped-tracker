# SPED Tracker

A   Next.js data tracker for special education teachers working in public schools. This app connects to Supabase and helps track student progress, accommodations, and IEP goals.

## Setup

1. Copy environment variables into `.env.local`:

   ```bash
   cp .env.local.example .env.local
   ```

2. Open `.env.local` and replace the placeholders with your Supabase values.

3. Install dependencies:

   ```bash
   npm install
   ```

4. Set the same Supabase environment variables in Vercel if you deploy there.

5. Verify your Supabase database tables exist (see Data Model below).

6. Run the development server:

   ```bash
   npm run dev
   ```

7. Open the app at `http://localhost:3000`.

## Supabase configuration

The app expects the following environment values:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Data model

The tracker works with the following Supabase tables:

### Core tables
- **students** - Student roster with name and grade level
- **case_managers** - Teachers or case managers assigned to students
- **goals** - IEP goals linked to students
- **weekly_progress** - Weekly progress entries tracking student performance

### Supporting tables
- **classes** - Class/period information
- **data_entry_people** - Staff who enter data
- **data_entry_assignments** - Assignments linking data entry staff to students and case managers

### Weekly Progress fields
The tracker records:
- student_id (required)
- case_manager_id (required)
- goal_id (optional)
- progress_notes (required)
- accommodations_used (optional)
- review_date (optional)
- created_at (auto timestamp)

## Typical workflow

1. Populate **students** table with your student roster
2. Populate **case_managers** table with teacher/case manager names
3. Create IEP **goals** for each student as needed
4. Use the SPED Tracker UI to log weekly progress entries
5. View recent entries and track accommodations per student

## Notes

This setup is intended for special education teams in public schools to record and review student progress data in real time.


## Master Schedule and Inclusion Support

The Master Schedule, Teacher Availability, and Inclusion Support pages use one shared schedule data model. They are administrator-only and require the existing Supabase `is_admin()` function.

Before using these pages on a deployment:

1. Open the Supabase project SQL Editor.
2. Run the contents of `supabase/setup_master_schedule.sql` once. It creates the schedule-entry and inclusion-assignment tables, conflict protections, administrator-only RLS policies, and authenticated-role grants. It does not modify the existing student, class, teacher, or progress records.
3. Confirm the `class_periods` table contains the campus periods and their correct sort order. The app intentionally does not invent period names or times.
4. Confirm `teachers` contains the staff directory. Master Schedule and Inclusion Support both use that same list.
5. In Supabase Data API settings, make sure the new tables are exposed to the Data API if your project uses the newer opt-in table exposure setting. The SQL script grants access to the authenticated role and enables RLS; both controls are required.
6. Sign in with an authorized administrator or scheduler account, open Master Schedule, select an accessible school and school year, and enter the campus schedule. Record Conference, PLC, and Off period blocks explicitly. A blank period is displayed as **Unrecorded**, never automatically as available.

### Shared schedule behavior

- A teacher can have only one active schedule entry per period and school year.
- Inclusion assignments reference a real teaching section from Master Schedule.
- An inclusion teacher cannot be assigned when they already have another schedule entry in that period. This is checked in the interface and enforced by a database trigger.
- Inclusion assignments count as teaching time in availability and teacher schedule views.
- Conference, PLC, and explicit Off period entries are treated as non-teaching time.
- Subject-family colors are based on the subject/department, so all Math courses share the same color.
- The Inclusion Support coverage flag is stored on the shared master-schedule section, not in a separate sample-data list.

The Supabase connection used by the GitHub/Vercel preview must point to the same project as production. The SQL setup must be applied to that project before testing the connected pages.


### AI Schedule Assistant

The Schedule Builder includes an advisory assistant for authorized administrators and campus schedulers. Each request verifies the signed-in user and selected school's access on the server. Schedule records are read with the caller's Supabase token, and the database policies also scope them by school. The model receives schedule structure with pseudonymous staff labels and aggregate counts from the browser-local course-demand worksheet. It does not receive student records, staff names, email addresses, or campus notes. The assistant cannot write schedule changes. Requests use Vercel AI Gateway with zero data retention and prompt training disallowed.

The administrator's question and schedule summary are sent to Vercel AI Gateway. Do not include student names, identifiers, IEP details, or other personal information in prompts. The request check rejects IEP/progress terms, explicit student or pupil identity fields, and email/phone patterns while allowing questions about aggregate course-request counts. It cannot recognize every name or sensitive phrase.

For local development, set the server-only `AI_GATEWAY_API_KEY`. Vercel deployments may use `VERCEL_OIDC_TOKEN` when AI Gateway OIDC is enabled. The model defaults to `openai/gpt-4.1-mini`; set `SPED_TRACKER_AI_MODEL` to override it. Never expose these credentials in a `NEXT_PUBLIC_` variable.

All assistant calls request zero data retention and disallow prompt training. ZDR routes only to eligible providers and can fail if none are available for the selected model. Vercel currently limits per-request ZDR to Pro/Enterprise teams, teams with AI Gateway credits, or teams with an active Token Pass. Confirm eligibility and provider availability before enabling an assistant.

### Student course-planning assistant

The student course-planning assistant is shown during an open course-selection window. It verifies the signed-in student through `claim_student_account()`, and sends only that student's course history, the school's active catalog for the selected year, next-grade level, and current request status. It does not send the student's name, email, ID, IEP, accommodations, or staff notes. Student questions containing the known student's name, student ID patterns, email addresses, or phone numbers are rejected. Responses are advisory; the assistant cannot save or submit course requests.

The route is disabled unless the server environment variable `STUDENT_COURSE_AI_APPROVED=true` is explicitly configured. Keep it disabled until district approval covers the provider, data handling, and student access. The repository currently does not define `claim_student_account()`, the course-selection tables, or their RLS policies in its checked-in migrations/setup SQL. A reviewed database migration must implement verified-email matching, one-to-one student account linking, and student/counselor row-level access before this feature can be enabled against a project. Student context is sent to Vercel AI Gateway with zero data retention and prompt-training disallowed; AI Gateway may reject requests if no eligible provider/account configuration is available. Set the server-only `AI_GATEWAY_API_KEY` (or configured Vercel OIDC) and optional `SPED_TRACKER_AI_MODEL` as above.


### Inclusion progress and IEP drafting assistant

The dedicated staff workflow is available at `/inclusion-support/assistant`, linked from Inclusion Support. It includes an assistant for reviewing recorded progress and drafting goal language for staff review. Its database RPCs return students only when the signed-in account maps to an active teacher with an active inclusion assignment to a section that the student is actively scheduled into for the selected year. The context RPC repeats that authorization check before returning the selected student's data. Student names are used only for server-side question filtering and are omitted from model context; student IDs are never sent to the model.

The assistant context includes active goal descriptions and up to 60 recent progress records, including notes and accommodations. These records are sensitive student education records. The endpoint stays disabled unless `INCLUSION_AI_APPROVED=true` is explicitly set after district/vendor approval. Requests use Vercel AI Gateway with zero data retention and prompt training disallowed. Responses are suggestions only: the assistant does not save goals, determine eligibility, or make placement/service decisions.

The SQL setup adds the inclusion AI RPCs but does not apply itself. Review and apply it only to the intended Supabase project. Confirm that `teachers.user_id` is correctly assigned to staff accounts, and that `student_schedule_entries.master_schedule_entry_id` accurately identifies each student's active inclusion section for the selected year. The assistant will return no students when those links are missing.
