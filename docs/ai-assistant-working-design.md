# SPED Tracker AI Assistant: Working Design

**Status:** Provisional. The target audiences are administrators building schedules, inclusion support staff reviewing student data and drafting IEP goals, and students planning next year's classes. Map the user's feature list into these workflows before implementation.

## Purpose

Add an assistant to SPED Tracker for (1) administrators building schedules, (2) inclusion support staff reviewing progress and drafting IEP goals, and (3) students planning next year's courses. These are separate workflows with different data access. The assistant should explain its suggestions and let the responsible person review them before any schedule or goal is saved.

## Workflows

### Administrator schedule builder

- Help administrators assemble and revise schedules from approved school data.
- Potential inputs: course offerings and sections, period/time slots, staff and room availability, capacity, course requests, prerequisites, student course requirements, and inclusion/service constraints.
- Use explicit constraints for rules that must never be violated; use the model to interpret requests, propose options, and explain tradeoffs.
- Show conflicts and unresolved constraints. Require administrator approval before writing a schedule.

**Repository context:** The connected schedule branch has a master schedule, teacher availability, inclusion assignments, and a course-demand/staffing worksheet. The student-planning branch has a local demo planner and staff-planning prototype. These branches are not in `main`; course catalog, section requests, student records, and rules still need to be confirmed against the user's list and the live schema. Keep schedule feasibility checks deterministic.

### Inclusion support review and IEP goal drafting

- Summarize only progress records the signed-in staff member is allowed to review. For data evaluation, show the dates and records used, describe trends cautiously, distinguish recorded observations from interpretation, and call out gaps or conflicting evidence.
- Draft measurable goal language from supplied evidence, with baseline, skill, measurement method, criterion, and review window where the source data supports them. Do not invent baselines, claim causation, or make eligibility/placement decisions.
- Link each draft to the evidence used and flag missing information instead of inventing it.
- Keep drafts editable and require qualified staff review and an explicit save action. Do not silently change an IEP.

**Open:** Confirm the goal format, progress data sources, staff-to-student/caseload permissions, and whether draft text should be stored in the app. Do not assume access to every student for every inclusion support user.

### Student course planning

- Help a student explore next-year course options based on the catalog, prerequisites, earned credits, graduation requirements, schedule availability, and the student's own stated interests.
- Restrict access to that student's own course-planning data and approved school-wide catalog information.
- Do not expose IEPs, accommodations, teacher observations, or other students' records in this workflow.
- Present recommendations as options for discussion with a counselor; require student/counselor confirmation before submission.

**Open:** Confirm how students sign in, what course-planning information is available, whether counselors approve requests, and what graduation rules apply. Student course planning must not inherit staff access or query IEP/progress data.

## Access matrix

| Audience | AI context allowed | AI context excluded | Approval before writes |
| --- | --- | --- | --- |
| Schedule administrators | Schedule structure, staff/room availability, course catalog, and only the course-demand details their role is allowed to use | IEPs, accommodations, progress notes, and other sensitive student records unless an explicit schedule rule requires an authorized minimum | Administrator reviews and confirms every proposed schedule change |
| Inclusion support staff | Progress observations, current goals, and relevant service data only for students in the staff member's verified caseload | Other students' records and unrelated personal or academic data | Qualified staff reviews and saves each goal draft; AI never edits an active IEP directly |
| Students | Their own course catalog options, earned/required credits, and their own course requests | IEPs, accommodations, staff notes, and all other students' records | Student reviews the recommendation; counselor approval follows the school's process |

## Security and data boundaries

- Enforce roles and row access in Supabase RLS and server-side request handlers; hiding a page or button in the browser is not authorization.
- Derive the user's identity and role from a verified session. Never accept a role, student ID, staff assignment, or admin claim supplied only by the browser as proof of access.
- Keep model credentials server-only. Do not send data from outside the caller's authorized scope to the model.
- Send only the context needed for the current request. Keep student-facing planning separate from staff-only progress and IEP workflows.
- Require explicit confirmation before saving generated content or schedule changes. Keep an audit record of who approved a write and what source records informed it.
- Treat model output as a draft; validate any structured schedule proposal against deterministic school rules before presenting it as feasible.

## Implementation shape to validate

1. Confirm the live Supabase schema, RLS policies, admin check, and user-to-role/caseload relationships.
2. Define the data model and deterministic schedule validation rules from the project list.
3. Add a server-only AI endpoint and distinct role-specific prompts/tools. Use the AI SDK with the project's selected provider and server-side credentials.
4. Add the three interfaces in the workflows where each audience already works.
5. Verify authorization at the database and request-handler layers, then validate each role's end-to-end flow using non-production records.



## Access-control findings to resolve before connecting AI to student records

- On `main`, `app/case-manager/page.tsx` reads the full student list from the browser and filters by an optional case-manager selector. The selector is a display filter, not authorization; the page has no session or role gate.
- The checked-in `supabase.sql` is schema documentation and defines no RLS policies. It contains `data_entry_assignments`, but the UI's optional case-manager filter does not use that mapping as an authorization boundary. The documented schema also differs from the fields queried by the case-manager page (for example, `goal_number`, `subject`, `students.case_manager`, and `is_active`), so it cannot safely serve as the AI's schema contract.
- On `main`, the admin page verifies a session but does not independently verify the administrator role; draft PR #4 addresses that UI check. The schedule branch's SQL protects only its new schedule tables and does not establish access rules for student, goal, or progress tables.
- Until the live database schema, RLS policies, and authenticated staff/student mappings are verified, the AI must not receive student identifiers, IEP content, progress notes, accommodations, or course records. Any service-side handler must check authorization before loading context; client-side filtering is insufficient.

## Current repository baseline

The user's confirmed audiences are:
1. Administrators building the master schedule.
2. Inclusion support staff evaluating progress data and drafting IEP goals.
3. Students planning next year's classes.

Treat these as three assistants with separate authorization and data boundaries. The user's feature list is still needed to settle detailed workflows, fields, and acceptance criteria.

### Schedule administrators

- The multi-school foundation branch contains the master schedule, inclusion coverage, and course demand/staffing planning workspace. A draft schedule assistant is on PR #6.
- The server route checks a signed-in user, calls `is_admin()`, reads schedule data using the caller's Supabase token, and asks for a school ID before loading a school's schedule.
- Closed draft PR #6 had a route/UI school-ID mismatch and no multi-school page scoping. Replacement draft PR #7 adds an explicit school selector, school-scoped schedule reads/writes/local demand storage, and server-side school-role checks. Its database setup adds matching school-scoped policies; it still needs a successful current build and review before use.
- `supabase/setup_master_schedule.sql` does not include the `school_id` columns present in `types/supabase.ts` on the foundation branch. Confirm and reconcile the actual migration before applying it. Do not rely on a client-side school selector as the security boundary.

### Inclusion support staff

- The existing `/inclusion-support` page manages staff-to-section coverage. It is not a student progress-review or IEP-goal drafting workflow.
- The case-manager page reads the student list and applies a user-selectable case-manager filter in the browser. That filter is not authorization. Its student detail queries read `goals` and `weekly_progress`; the page does not verify the signed-in user's role or assigned caseload before loading them.
- The foundation types include `case_managers.user_id`, `data_entry_assignments`, `goals`, and `weekly_progress`, but the checked-in SQL documentation has no working RLS policy definitions for these student records. Types and UI queries do not prove live database permissions.
- Do not connect progress records, goal text, accommodations, student names, or identifiers to an AI route until a trusted staff-to-student mapping and enforced RLS policies are verified. The assistant must load the authorized caseload server-side, cite the dated records used, and save goal text only as an explicit staff-approved draft.

### Students planning classes

- The foundation branch has a real `/course-selection` flow, student Google sign-in, a `claim_student_account()` RPC, course history, school course offerings, and student course requests. Its current recommendations are deterministic; there is not yet an AI assistant.
- The student page uses the claim RPC to obtain the signed-in student's record and loads course history and requests for that student. The setup guide says student RLS limits access to the student's own records.
- The table definitions and `claim_student_account()` implementation are not in the checked-in generated types or SQL migration set. The live Supabase project is not available through the connected database account, so the claimed RLS behavior cannot be independently verified here.
- A student assistant can be designed around that existing course-selection flow, but its server endpoint must independently verify the student claim, query only that student's own authorized course context, exclude IEP and staff notes, and keep counselor approval in the existing request process.

## Shared security requirements

- Verify the user's session and role on the server. Treat browser-provided role, school, staff, or student IDs as selectors, never proof of access.
- Use the caller's authenticated Supabase client for data reads so database policies apply. Fail closed on missing, inconsistent, or unverifiable schema and permissions.
- Keep AI credentials server-only. Send only the minimum context needed for that specific workflow, with identifiers and unrelated fields omitted.
- Treat suggestions as drafts. Validate schedule rules deterministically; require staff review before saving goal drafts; keep student course requests in the counselor review flow.
- Keep an audit trail for approved writes that records the responsible user and source records, without logging full prompts or sensitive record text unnecessarily.

## Known repository and environment limits

- The default `main` branch is the weekly progress tracker; its case-manager view has the access-control issue described above.
- The checked-in `supabase.sql` is documentation, not an authoritative migration, and differs from app queries. The schedule setup SQL also needs reconciliation with the multi-school schema.
- PR #6 was closed because it conflicted with `feature/elevated-multischool-foundation`; replacement PR #7 is an open, mergeable draft against that branch. The latest automatic Vercel build has not yet completed successfully, and its preview branch may lack configured Supabase preview variables. Do not treat a build alone as evidence of working database permissions.
- The current Vercel production and preview settings were previously observed to use the same Supabase project. Do not point experimental AI workflows at production student records without confirming the intended staging and data-processing setup.
