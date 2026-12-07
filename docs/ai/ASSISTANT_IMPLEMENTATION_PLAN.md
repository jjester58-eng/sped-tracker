# ElevatEd AI Assistants — Implementation Plan

Status: implementation branch created from the current PR #17 security-remediation head. AI remains disabled by default. No live student data is sent to an AI provider.

## Product sequence

The first release includes two visible assistants. SPED is the second deliverable in this same implementation track, not a distant roadmap item.

### 1. Schedule Assistant

**Placement:** Master Schedule / Build Schedule workspace.

**Initial capabilities**
- Explain course-demand totals and section calculations.
- Flag possible staffing, room, period, and inclusion-coverage conflicts.
- Compare proposed options and identify information an administrator still needs.
- Explain assumptions and distinguish recorded facts from suggestions.

**Data boundary**
- Use aggregate course-demand counts and schedule structure.
- Pseudonymize staff references before model submission.
- Do not send student names, IDs, individual course requests, IEP data, progress notes, or accommodations.
- Do not let the model write, publish, or modify a schedule.

### 2. SPED Progress Assistant

**Placement:** Case Manager Workspace, on an individual student's authorized record.

**Initial capabilities**
- Summarize documented progress evidence across a selected review period.
- Compare observations to the wording and measurement criteria of an existing IEP goal.
- Identify where evidence is missing, inconsistent, or too vague to support a progress statement.
- Draft neutral, evidence-linked progress language for a case manager to review and edit.

**Data boundary**
- First demonstration uses fictional students, goals, accommodations, and observations only.
- Live use requires a server-side authorization check that confirms the caller is the student's current case manager or an authorized school administrator.
- Load only the selected student's minimum necessary records through caller-scoped Supabase/RLS access.
- Do not send data for other students in the caseload.
- Do not make eligibility, disability, placement, service, or goal decisions.
- Never write an AI response directly into an official IEP or progress record. Human review and explicit save remain required.

## Shared controls required before provider calls

1. Global emergency kill switch, default off.
2. District-level AI entitlement plus explicit approval for each assistant.
3. Assistant-specific role and campus/student scope checks.
4. District-approved provider and exact model allowlist.
5. Per-user and per-district request/token budgets with durable rate limiting.
6. Metadata-only audit trail: actor, district, campus, assistant, model, outcome, usage, and duration. No prompts, student records, or generated text in ordinary logs.
7. Input and output size limits, timeout, safe error handling, and no-store responses.
8. Provider privacy/retention/training/subprocessor review and district approval before any student data is transmitted.

A package entitlement such as `ai_assistants` is not, by itself, proof that a district has approved a provider or a specific student-data use case.

## Build order

- [x] Establish a dedicated AI implementation branch from the current PR #17 security-remediation head.
- [x] Port the shared AI service foundation onto that branch.
- [x] Draft district assistant approvals, exact model allowlists, request quotas, and metadata-only audit persistence in a disabled-by-default migration (review/testing still required).
- [x] Implement the Schedule Assistant route using school-scoped, pseudonymized schedule-only context (build and security tests pending).
- [x] Add the Schedule Assistant UI to the authenticated AI Assistants workspace.
- [x] Implement the SPED Progress Assistant route with current-case-manager authorization and strict one-student data scope (build and security tests pending).
- [x] Add the SPED assistant UI with RLS-filtered student selection and review-only output.
- [ ] Demonstrate both assistants with fictional records.
- [ ] Complete privacy/vendor review and role-based staging tests before enabling any live student-data workflow.

## District AI control migration draft\n\nThe branch includes `20261207110000_add_district_ai_assistant_controls.sql`. It adds per-district, per-assistant approval and enablement, exact model allowlists, request quotas, and metadata-only usage/audit records. `begin_ai_assistant_request` checks district entitlement, approval, role/module scope, school scope, and (for SPED) current student case-manager scope before reserving a request. `finish_ai_assistant_request` records success/error metadata. Direct client access to usage records is revoked.\n\nThe quotas are request-count limits, not dollar/token budgets. Actual token/cost metering and budget enforcement still need a verified Gateway usage response and billing limits. The migration has not been applied to any database and requires SQL review plus clean staging tests.\n\n## Current implementation status\n\nThe branch now includes `/ai-assistants`, `/api/ai/schedule`, and `/api/ai/sped-progress`. The Schedule Assistant uses fixed review tasks rather than free-form prompts, pseudonymizes staff references, and submits only schedule structure plus aggregate demand counts. The SPED Progress Assistant accepts one selected student, reads only that student's active goals and latest eight progress entries through the caller-scoped Supabase client, redacts obvious direct identifiers, and returns a draft without writing to the database. Both routes require the shared AI core, the district approval/quota RPCs, and the global kill switch. Neither assistant is currently enabled.\n\nThe SPED route still processes sensitive progress-note content when a district explicitly approves and enables it. Direct-identifier redaction is not anonymization and cannot reliably remove indirect identifiers from free text. Complete vendor privacy review and district approval before enabling it.\n\n## Current limitations

- This branch contains the shared service foundation, not a functioning assistant UI or enabled route yet.
- The shared service is intentionally gated by `AI_GLOBAL_ENABLED=true`, and the default configuration remains false.\n- The shared service now requires each route to provide both a durable rate-limit callback and an audit callback; routes must not bypass the database controls.
- District-specific AI approval, durable usage controls, and audit persistence still need schema and implementation.
- Existing schedule and case-manager screens must be checked for campus and student scoping before any AI route is connected to their data.
- Do not merge this branch, apply migrations to production, or enable AI for live district data until the security and approval gates above pass.
