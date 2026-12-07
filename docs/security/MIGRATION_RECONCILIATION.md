# ElevatEd security migration reconciliation

**Status: original migration history recovered; clean rebuild still required**

This document records how the missing migration source was recovered. It does not authorize changes to the live Supabase project.

## What was found

The live database's `supabase_migrations.schema_migrations` table stores the original forward SQL in its `statements` array. The migration names alone were not sufficient, but the SQL bodies were recoverable.

- Recovered all 28 pre-PR #15 migrations from the connected database's migration history.
- Added the original SQL bodies under their exact timestamp/name filenames in this branch.
- Compared the contents of all 28 restored files byte-for-byte against the corresponding database `statements[1]` values. All 26 matched exactly.
- The live history has no rollback statements recorded for these 26 migrations (`rollback` is null); do not invent rollback scripts or attempt automatic reversal.

## Important bootstrap correction

The PR #15 base branch also contained `20261201150000_elevated_secure_schema.sql`. That migration is **not** present in the live database's migration history.

It creates an older/alternate schema and overlaps with 11 tables created by the actual multi-district core migration `20261202125711_elevated_multischool_core`. Those overlapping table definitions are not interchangeable. Keeping the extra file in the canonical migration chain could create the wrong tables before the real multi-district schema is applied.

For that reason, this remediation branch removes `20261201150000_elevated_secure_schema.sql` and restores the migration chain that is actually recorded in Supabase. The deletion is visible in this PR and should be reviewed before merge.

## Canonical migration chain

The restored branch now contains:
- 26 recovered original migrations from `20261202125711` through `20261206025918`.
- The 17 PR #15 least-privilege migrations from `20261206213246` through `20261206214602`.
- The additional remediation migration `20261207090000_close_admin_progress_and_directory_gaps.sql`.

The expected canonical chain therefore has 43 migrations through PR #15, followed by the remediation migration. The superseded `20261201150000` migration is excluded.

## Required verification before merge

1. Compare the complete migration filename/version list on this branch with the live migration history. Confirm that all 45 existing database versions are present exactly once and that no extra legacy migration remains.
2. Restore or create a temporary staging database with no student records.
3. Apply the canonical migration chain from an empty database in timestamp order.
4. Compare tables, columns/defaults, constraints, indexes, sequences, views, functions and their owners/security settings, triggers, RLS enable/force state, every policy, grants/default privileges, and required non-personal seed/configuration data.
5. Confirm a second clean rebuild yields the same schema and security state.
6. Run the authenticated role-session matrix in `AUTHORIZATION_TEST_MATRIX.md`.

## Safety gates

- Do not load student PII into demo or staging fixtures.
- Do not apply this branch's remediation migration directly to the existing live Weatherford database yet.
- Do not merge PR #15 or PR #17, or deploy production, until clean-install, role-session, and application tests pass.
