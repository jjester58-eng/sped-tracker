# ElevatEd security migration reconciliation

**Status: migration filenames recovered; two SQL-body comparisons remain unresolved; clean rebuild still required**

This document records how the missing migration source was recovered. It does not authorize changes to the live Supabase project.

## What was found

The live database's `supabase_migrations.schema_migrations` table stores the original forward SQL in its `statements` array. The migration names alone were not sufficient, but the SQL bodies were recoverable.

- Recovered all 28 pre-PR #15 migration files from the connected database's migration history.
- Added files under their exact timestamp/name filenames in this branch.
- The prior comparison notes establish exact byte-for-byte matches for 26 of the 28 restored SQL bodies. The remaining two have not yet been independently reconciled; do not describe all 28 as byte-for-byte verified until that comparison is completed.
- The live history has no rollback statements recorded for the original migrations; do not invent rollback scripts or attempt automatic reversal.

## Important bootstrap correction

The PR #15 base branch also contained `20261201150000_elevated_secure_schema.sql`. That migration is **not** present in the live database's migration history.

It creates an older/alternate schema and overlaps with 11 tables created by the actual multi-district core migration `20261202125711_elevated_multischool_core`. Those overlapping table definitions are not interchangeable. Keeping the extra file in the canonical migration chain could create the wrong tables before the real multi-district schema is applied.

For that reason, this remediation branch removes `20261201150000_elevated_secure_schema.sql` and restores the migration chain that is actually recorded in Supabase. The deletion is visible in this PR and should be reviewed before merge.

## Canonical migration chain

The connected live database currently reports 45 migration versions:

- 28 original multi-district/platform migrations, from `20261202125711` through `20261206025918`.
- 17 PR #15 least-privilege migrations, from `20261206213246` through `20261206214602`.
- The remediation migration `20261207090000_close_admin_progress_and_directory_gaps.sql` is additional and is not yet applied to the live database.

The branch contains the 28 original migration filenames and the 17 PR #15 migration files. The two outstanding SQL-body comparisons must be resolved before calling the restored migration chain fully verified. The superseded `20261201150000` migration is excluded.

## Required verification before merge

1. Compare all 28 restored SQL files byte-for-byte with the corresponding live `statements[1]` values and document the two outstanding comparisons.
2. Confirm the complete migration filename/version list contains all 45 existing database versions exactly once, with no extra legacy migration.
3. Restore or create a temporary staging database with no student records.
4. Apply the canonical migration chain from an empty database in timestamp order.
5. Compare tables, columns/defaults, constraints, indexes, sequences, views, functions and their owners/security settings, triggers, RLS enable/force state, every policy, grants/default privileges, and required non-personal seed/configuration data.
6. Confirm a second clean rebuild yields the same schema and security state.
7. Run the authenticated role-session matrix in `AUTHORIZATION_TEST_MATRIX.md`.

## Safety gates

- Do not load student PII into demo or staging fixtures.
- Do not apply this branch's remediation migration directly to the existing live Weatherford database yet.
- Do not merge PR #15 or PR #17, or deploy production, until clean-install, role-session, and application tests pass.
