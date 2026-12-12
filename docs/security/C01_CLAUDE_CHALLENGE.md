# Claude Code independent challenge: C-01 district isolation

You are the independent security reviewer for ElevatEd. Review the C-01 remediation on branch
security/phase-1-tenant-and-identity in jjester58-eng/sped-tracker.

## Scope and safety rules

- Review only. Do not edit files, commit, push, merge, deploy, or apply migrations to any hosted Supabase project.
- Never connect to or modify the production Supabase project.
- You MUST apply the candidate migration to a disposable local Supabase/PostgreSQL database as part of verification. Local migration execution is required and is not prohibited by this instruction.
- Use only a disposable local database with synthetic records. Do not use a hosted staging project for this challenge.
- Do not use real student, staff, IEP, progress, or schedule information.
- Treat this as an adversarial review. Do not assume the migration is correct because it has comments or tests.
- Report every uncertainty. A migration applying successfully is not proof of authorization.

## Files to review

- supabase/migrations/20261212090000_c01_enforce_district_tenant_boundaries.sql
- supabase/tests/c01_cross_district_isolation.sql
- All earlier migrations that create or modify user_memberships, schools, private.is_school_admin, private.is_district_admin, private.has_district_access, private.has_school_access, and RLS policies on student, IEP, progress, meeting, staff directory, schedule, and other district-owned tables.
- Every SECURITY DEFINER function or public RPC that accepts a district, campus, student, membership, or staff identifier.

Compare the branch against its parent/base branch. Review the complete diff, not just the new migration.

## Required attack scenarios

Attempt to prove that any of these still work:

1. District A administrator reads, inserts, updates, or deletes District B records.
2. District B administrator does the same against District A.
3. Campus A administrator reaches another campus in District A or any campus in District B without an explicitly intended district-wide role.
4. A campus administrator creates or promotes a user to district_admin or school_admin.
5. A campus administrator grants * or otherwise escalates enabled module permissions.
6. A district administrator pairs District A's district_id with District B's school_id.
7. A user changes an existing membership's district_id or changes a campus's district_id.
8. A malformed legacy membership (district_admin with a campus ID, or school_admin with NULL school_id) still grants authority.
9. A user with memberships in multiple districts can exploit UPDATE/DELETE policy behavior to move or alter another district's membership.
10. A direct table query, view, RPC, SECURITY DEFINER function, or alternate application route bypasses the corrected helpers.
11. Permissive RLS policies combine with OR semantics to restore access that the new policy intends to deny.
12. A school administrator can use a forged user ID, membership ID, school ID, or district ID to affect a different tenant.
13. Existing district-owned child records can be reached through foreign-key joins even when the caller cannot read the parent student row.
14. Platform-admin bypass behavior creates a C-01 gap. Specifically identify the dependency on the existing email-based allowlist and distinguish this from P-01, which is scheduled next.
15. A District A administrator creates a new District A membership for a user_id that already has an active District B membership. Determine whether this creates unintended multi-district access, whether the product intentionally supports staff working across districts, and what control/audit requirement is needed. Do not silently assume either policy.

## Required technical checks

- Verify migration ordering and compatibility with the canonical migration chain.
- Verify the composite foreign key and role-scope constraints against the real schema definitions.
- Check existing data compatibility. Identify which existing rows would cause validation to fail. Do not query real student data; membership metadata only in disposable staging.
- Check trigger ordering relative to RLS USING/WITH CHECK evaluation.
- Check SECURITY DEFINER ownership, search_path, schema usage, and EXECUTE grants.
- Check every policy's command, roles, USING, and WITH CHECK expressions.
- Check whether a FOR ALL policy inadvertently grants SELECT or creates unexpected policy interactions.
- Check if district admins are supposed to create school-admin and district-admin memberships and whether the migration preserves that workflow.
- Run the complete migration chain on a clean local rebuild, then execute `supabase/tests/c01_cross_district_isolation.sql` using the local database connection. The GitHub Actions workflow `.github/workflows/c01-tenant-isolation.yml` performs this sequence.
- Verify the C-01 test file actually exercises RLS as separate authenticated identities and that all fixtures roll back.
- Specifically test the campus-scoped case-manager foreign keys for students, weekly_progress, meetings, and data_entry_assignments.
- Verify the school-admin membership allowlist preserves the legacy `student_data` and `scheduler` module aliases used by current staff workflows, while rejecting unknown module keys.
- Add adversarial tests mentally or in a disposable local copy, but do not change the repository.

## Required output

Return a concise but rigorous report with:

1. Verdict: PASS, PASS WITH BLOCKERS, or FAIL. Never say PASS if local migration/test execution was not performed.
2. Critical/High/Medium/Low findings, each with exact file and line references.
3. Repro steps for every confirmed bypass, including the authenticated role and synthetic IDs.
4. Migration compatibility issues and any existing rows that would prevent validation.
5. Test gaps: attacks not covered by c01_cross_district_isolation.sql.
6. Exact recommended corrections, without applying them.
7. Evidence: commands run, test output, and whether a clean rebuild succeeded.

Do not rubber-stamp the work. Your job is to find a path across the district boundary if one exists.

## Second-pass review notes

The first review reported that the test file failed, CI could not execute it, and the school-admin module allowlist blocked teacher data entry. The remediation branch now includes:
- A local-only Supabase CLI configuration and GitHub Actions clean-rebuild workflow.
- Regression assertions for cross-campus case-manager references and the legacy `student_data` / `scheduler` membership module aliases.
- Test assertions for row-level UPDATE denials that correctly handle both a trigger exception and an RLS-filtered zero-row update.

Do not assume these corrections work. Inspect the current branch, run the workflow, and report any new failures with exact output. Also evaluate the unresolved policy question in attack scenario 15: a district admin may provision a new membership for a user who already has a membership in another district. Determine whether multi-district staff identities are intentionally supported; do not recommend blocking them without identifying the product impact and required invitation/verification/audit controls.
