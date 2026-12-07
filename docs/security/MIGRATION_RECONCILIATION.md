# ElevatEd security migration reconciliation

**Status: all 45 existing migration SQL bodies verified byte-for-byte; clean rebuild still required**

This document records how the missing migration source was recovered. It does not authorize changes to the live Supabase project.

## What was found

The live database's `supabase_migrations.schema_migrations` table stores the original forward SQL in its `statements` array. The migration names alone were not sufficient, but the SQL bodies were recoverable.

- Recovered all 28 pre-PR #15 migration files from the connected database's migration history.
- Recovered and replaced all 17 PR #15 security migration files from the connected database's migration history. The prior branch versions differed from the SQL actually recorded as applied, so they were not suitable as the authoritative clean-install source.
- Compared SHA-256 hashes of each branch file against the corresponding `statements[1]` value stored in Supabase. All 45 of 45 existing migration SQL bodies match byte-for-byte.
- The hash comparison was performed against the SQL text itself, including whitespace and comments; the branch files were restored from the database's recorded statements before the final verification.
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

The branch contains all 45 existing migration filenames (28 original platform migrations and 17 PR #15 security migrations), each with a byte-for-byte verified SQL body. The remediation migration `20261207090000_close_admin_progress_and_directory_gaps.sql` is an additional, un-applied migration. The superseded `20261201150000` migration is excluded.

## Required verification before merge

1. **Complete:** Compare all 45 existing migration files byte-for-byte with their corresponding live `statements[1]` values. All 45 hashes match.
2. **Complete:** Confirm the live database reports exactly those 45 versions, and the branch has the corresponding 45 migration files once each. The legacy `20261201150000` migration is excluded.
3. Restore or create a temporary staging database with no student records.
4. Apply the canonical 45-migration chain plus the remediation migration from an empty database in timestamp order.
5. Compare tables, columns/defaults, constraints, indexes, sequences, views, functions and their owners/security settings, triggers, RLS enable/force state, every policy, grants/default privileges, and required non-personal seed/configuration data.
6. Confirm a second clean rebuild yields the same schema and security state.
7. Run the authenticated role-session matrix in `AUTHORIZATION_TEST_MATRIX.md`.

## Additional remediation checks

- The live `weekly_progress` table has explicit column-level INSERT grants. The remediation migration now revokes both table-level and all existing column-level INSERT grants; a table-level revoke by itself would not close that path.
- Meeting read, update, and delete policies are all reassignment-aware. The current case manager can access the student's meeting history even if a historical row retains the previous case-manager ID; a former creator/owner does not retain update or delete rights solely because they created the meeting.

## Safety gates

- Do not load student PII into demo or staging fixtures.
- Do not apply this branch's remediation migration directly to the existing live Weatherford database yet.
- Do not merge PR #15 or PR #17, or deploy production, until clean-install, role-session, and application tests pass.
