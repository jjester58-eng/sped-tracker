# SPED Tracker AI Assistant: Working Design

**Status:** Provisional. Based on the three audiences described in the project discussion; refine this with the user's feature list before implementation.

## Purpose

Add an assistant to SPED Tracker for (1) administrators building schedules, (2) inclusion support staff reviewing progress and drafting IEP goals, and (3) students planning next year's courses. These are separate workflows with different data access. The assistant should explain its suggestions and let the responsible person review them before any schedule or goal is saved.

## Workflows

### Administrator schedule builder

- Help administrators assemble and revise schedules from approved school data.
- Potential inputs: course offerings and sections, period/time slots, staff and room availability, capacity, course requests, prerequisites, student course requirements, and inclusion/service constraints.
- Use explicit constraints for rules that must never be violated; use the model to interpret requests, propose options, and explain tradeoffs.
- Show conflicts and unresolved constraints. Require administrator approval before writing a schedule.

**Open:** The repository currently has class periods and class names, but no evident course catalog, section capacity, room/staff availability, schedule constraints, or schedule-building workflow. Confirm which schedule the list refers to and which rules are hard requirements.

### Inclusion support review and IEP goal drafting

- Summarize only progress records the signed-in staff member is allowed to review.
- Draft measurable goal language from supplied evidence, with baseline, skill, measurement method, criterion, and review window where the source data supports them.
- Link each draft to the evidence used and flag missing information instead of inventing it.
- Keep drafts editable and require qualified staff review and an explicit save action. Do not silently change an IEP.

**Open:** Confirm the goal format, data sources, authorized caseload model, and whether draft text should be stored in the app.

### Student course planning

- Help a student explore next-year course options based on the catalog, prerequisites, earned credits, graduation requirements, schedule availability, and the student's own stated interests.
- Restrict access to that student's own course-planning data and approved school-wide catalog information.
- Do not expose IEPs, accommodations, teacher observations, or other students' records in this workflow.
- Present recommendations as options for discussion with a counselor; require student/counselor confirmation before submission.

**Open:** Confirm how students sign in, what course-planning information is available, whether counselors approve requests, and what graduation rules apply.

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

## Repository findings

- The default `main` branch is a weekly progress tracker; its CSV uploader advertises a `schedule` column but does not persist it.
- Schedule work already exists on feature branches. `feature/connected-master-schedule` has Supabase-backed master schedule and inclusion assignment pages plus `supabase/setup_master_schedule.sql`. PR #2 merged that work into `feature/student-scheduler-baseline`, not into `main`.
- The connected schedule SQL enables RLS and limits schedule table access to `public.is_admin()`. The README calls Inclusion Support administrator-only, but the page currently sets `authorized` to true on mount. The UI role check and database policies need to agree; RLS must remain the actual access boundary.
- `feature/student-scheduler-baseline` includes staff planning and student schedule pages backed by fictional browser-local demo data. The student page explicitly says it has no login; it is not a production student account or course-request system.
- The connected branch's package manifest has no AI SDK dependency or API route. The repository does not yet show an AI assistant.
- PR #2 says the schedule SQL was not applied to the live Supabase project. Vercel's `edutrack` production and preview settings point to the same Supabase project, but that project is not available in the connected Supabase account. The checked-in `.env.local.example` points to a different project reference, so verify which project local development should use.
