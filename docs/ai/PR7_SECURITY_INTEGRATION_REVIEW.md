# PR #7 AI Security and Integration Review

Review date: 2026-12-07

Status: architecture review only. No PR merged, no deployment created, no Supabase migration applied, and no student data accessed.

## Executive decision

Preserve the three assistant workflows from PR #7, but do not merge PR #7 directly into the current security line and do not enable student-record AI in production.

PR #7 is based on `feature/elevated-multischool-foundation`. The current security line is `security/antigravity-remediation` (PR #17, based on PR #15). GitHub comparison reports the branches have diverged: the PR #7 head is 142 commits ahead and 87 commits behind the current security branch, with a merge base at `171bba6ded5149958dafb21580db372739528f26`. A direct merge would bring a large amount of unrelated authentication, student portal, scheduling, and schema work into the security branch. Integration must be selective and performed after the security foundation is settled.

## What PR #7 contains

1. Schedule Assistant: server route reads school-scoped periods, teachers, schedule entries, inclusion assignments, and browser-supplied aggregate course-demand rows. It pseudonymizes teacher labels and excludes student records and staff names from model context. It is advisory and does not write schedule changes.
2. Inclusion Progress Assistant: staff UI obtains assigned students through `inclusion_ai_students`; server route calls `get_inclusion_ai_context`, checks the assigned-student list, redacts known names and common identifiers, and sends a limited progress/goal context to the model. Output is advisory and unsaved.
3. Student Course Planning Assistant: server route verifies the user, calls `claim_student_account()`, loads only that student's course history and campus catalog, checks an open course-selection window, and sends a reduced context. Output is advisory and cannot submit course requests.

The two student-record assistants have environment gates (`INCLUSION_AI_APPROVED` and `STUDENT_COURSE_AI_APPROVED`) set false in the example environment file. These are global deployment environment flags, not per-district approvals.

## Findings and required changes

### A. Branch and migration integration — BLOCKER

- PR #7 is based on an older multischool foundation and is substantially divergent from PR #17's security branch.
- PR #7 adds/changes authentication, student portal, course selection, schedule setup, and generated Supabase types in addition to the three AI features.
- Its `supabase/setup_master_schedule.sql` is a setup script with schema changes and backfills, not a migration sequence proven against the reconciled 45-migration history.
- PR #7 explicitly documents that `claim_student_account()`, course-selection tables, and their RLS policies are not present in its checked-in migrations/setup SQL.

Required action: do not merge PR #7 as a unit. Rebase/reimplement only the AI workflow files and their minimum schema dependencies on top of the accepted security branch. Convert required database changes into reviewed, ordered migrations. Reconcile generated types only after schema is finalized.

### B. No shared AI service — HIGH

Each route independently implements token parsing, Supabase client setup, Gateway calls, model selection, timeout handling, response parsing, and error responses.

Required action: create a server-only shared AI service with:
- Verified Supabase user/session helper.
- District and campus membership/role authorization.
- Module entitlement and district AI approval checks.
- Model allowlist and centralized Gateway request.
- Common request/response size limits, timeout, no-store behavior, and safe error handling.
- Per-district and per-user usage limits/cost metering.
- Audit metadata that records actor, district, assistant, model, timestamp, and outcome without copying prompts or student records into ordinary logs.

### C. AI enablement is not district-scoped — HIGH

The inclusion and student course assistants use global environment variables. A single deployment flag cannot express different district approval, module entitlement, data-processing terms, or staged rollout.

Required action: add server-enforced district AI settings/entitlements. Environment variables may be a global emergency kill switch, but must not be the sole approval mechanism. Default must remain disabled. Verify authorization on every request, not only in UI visibility.

### D. Privacy claims need evidence — BLOCKER before student-data pilot

The inclusion route sends pseudonymized goal text, progress notes, and accommodation descriptions. The route removes names and common identifiers, but free text can still contain indirect identifiers or sensitive details. Pseudonymization is not anonymization.

PR #7 requests Gateway zero-data-retention and no-prompt-training options. The repository does not prove that the selected model/provider actually qualifies for those controls or that the active Gateway account has the required eligibility and configuration.

Required action:
- Obtain district approval and complete vendor/privacy review before any student record is sent.
- Verify current Gateway/provider ZDR eligibility, retention behavior, training settings, subprocessors, and contractual terms for the actual account/model.
- Minimize context to only fields necessary for the requested task.
- Add robust redaction/structured data handling and tests; do not rely on prompt instructions as a privacy control.
- Keep student-data assistants disabled until the district authorizes the exact use case and provider configuration.
- Document retention, incident handling, access, and deletion behavior.

### E. Authentication and authorization must be retested against PR #15/#17 — BLOCKER

PR #7 routes construct a Supabase client using the publishable key and caller bearer token, which is the correct general pattern for preserving RLS, and the inclusion route uses scoped RPCs. However, the required RPC definitions and policies are not proven to exist in the current security branch/database.

The schedule route separately checks `is_admin()` or an active `scheduler` membership for the supplied school ID. This must be checked against the current membership schema and fail-closed admin implementation after integration. Do not assume the older base's `is_admin()` and membership semantics are equivalent to PR #17.

Required action: rerun the PR #17 role matrix for every assistant route, including cross-district school IDs, inactive memberships, revoked roles, student/counselor boundaries, reassignment, malformed tokens, and RPC failures. Confirm all relevant RPCs are granted only to intended roles and enforce school/district scope internally.

### F. Gateway credential handling — MEDIUM

The inclusion and student routes fall back to reading `x-vercel-oidc-token` from the incoming request headers as a Gateway bearer credential. Request headers are caller-controlled unless a trusted platform boundary strips/replaces them; do not treat an arbitrary inbound header as a server credential.

Required action: use a server-side environment secret or a platform-issued server credential obtained through a trusted server mechanism. Never forward an untrusted client-provided header as an API credential. Confirm the selected credential is scoped to the intended project and cannot be reused as an application authorization token.

### G. AI output must remain separate from authoritative decisions — HIGH

Current prompts appropriately say the assistants cannot write schedules, determine eligibility/services/placement, or submit course requests. Preserve these restrictions in code and UI.

Required action:
- AI may explain, summarize, and draft only.
- Deterministic application logic must validate schedule constraints and course prerequisites/credit rules.
- Any saved change must go through the ordinary authorized application workflow with human confirmation and an audit trail.
- Label generated content as AI draft/suggestion and require staff review before copying it into official records.
- Never let model output execute SQL, call privileged tools, or directly mutate student, IEP, schedule, or course-request records.

### H. Operational protections — MEDIUM

The routes have request-size limits and 30-second timeouts, but no visible per-user rate limiting, district budget controls, or centralized usage accounting.

Required action: implement rate limits and spend caps before enabling a district. Set conservative model/token limits, record usage metadata, and provide a district-level kill switch.

## Recommended target architecture

```text
Authenticated ElevatEd user
        |
        v
Server AI endpoint (assistant-specific input validation)
        |
        v
Shared authorization/context service
  - verify session
  - resolve district + campus membership
  - check role + module entitlement
  - check district AI approval + global kill switch
  - fetch only authorized, minimum-necessary context
        |
        v
Shared AI Gateway service
  - approved model/provider allowlist
  - verified privacy configuration
  - token/time/rate/cost limits
  - no privileged tools or database writes
        |
        v
Advisory response + safe audit metadata
        |
        v
Human review in ordinary ElevatEd workflow
```

## Integration sequence

1. Complete and validate PR #15/#17 security work; keep production untouched until migration and role tests pass.
2. Create an AI integration branch from the accepted security branch, not from PR #7's old base.
3. Port only the three assistant UI/API workflows, reviewing each changed file against current auth and database helpers.
4. Build the shared AI service and district-scoped entitlement/approval checks before enabling any endpoint.
5. Implement only the schedule assistant first using synthetic/non-student data. Validate schedule constraints with deterministic code, not model judgment.
6. Review the inclusion assistant's privacy model and test redaction with synthetic adversarial examples. Keep it disabled until written district/vendor approval.
7. Defer the student course assistant until student identity linking, course-selection schema, and RLS are implemented and tested independently.
8. Run unit, route authorization, prompt-injection, privacy-redaction, cross-district, rate-limit, and browser tests in disposable staging before any pilot.
9. Pilot with synthetic data first. Only use real student records after district authorization and privacy review.

## Current disposition

- PR #7: open draft, unmerged.
- PR #17: open draft, unmerged.
- No production migration applied for PR #17.
- No staging branch created.
- No student data sent to an AI provider as part of this review.
- No deployment or live AI request test performed.
- AI architecture review documented; implementation and runtime verification remain outstanding.
