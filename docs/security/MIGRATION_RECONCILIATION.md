# ElevatEd security migration reconciliation

**Status: blocked from clean-install / production readiness**

This document records the migration-source discrepancy found during the independent security review. It is intentionally not a replacement migration and does not authorize changes to the live Supabase project.

## Verified repository state

- The PR #15 base branch, `feature/elevated-security`, contains only `20261201150000_elevated_secure_schema.sql` in `supabase/migrations/`.
- The PR #15 head branch contains that initial file plus the 17 least-privilege migrations added by PR #15.
- The repository's older `supabase.sql` is a short legacy schema note (students, case managers, classes, goals, weekly progress, and data-entry tables). It is not a bootstrap for the current multi-district application.
- The connected Supabase project's migration history contains 26 earlier migrations that are not present in the PR #15 base branch. Those include the multi-district core, student lifecycle, staff access, student portal/course selection, campus schedule configuration, district module entitlements, and Weatherford campus/schedule seeds.
- The connected project's migration history records migration versions and names; it does not provide the original SQL bodies for those missing migrations.

## Missing pre-PR #15 migration history

The live database reports these versions before the PR #15 security changes:

| Version | Migration |
|---|---|
| 20261202125711 | elevated_multischool_core |
| 20261202125814 | student_scope_and_data_entry_security |
| 20261202130726 | lock_down_rls_auto_enable |
| 20261203210343 | student_lifecycle_academic_progression |
| 20261203210644 | student_status_history_admin_write_policy |
| 20261204161528 | staff_access_roles_and_profile_bootstrap |
| 20261204161701 | enforce_active_staff_student_scope |
| 20261204163214 | student_accounts_and_course_selection_v2 |
| 20261204163353 | course_offering_catalog_fields_and_submit_limit |
| 20261204163743 | add_counselor_role |
| 20261204163802 | allow_counselors_to_manage_course_windows |
| 20261204164121 | staff_directory_account_linking_and_assignment_admin |
| 20261204164230 | platform_admin_staff_directory_visibility_and_link_backfill |
| 20261204164256 | lock_submitted_course_requests_after_approval |
| 20261204164312 | move_student_auth_definers_into_private_schema |
| 20261204164729 | allow_students_to_read_own_graduation_requirements |
| 20261205211356 | add_school_schedule_configuration_and_harden_student_claim |
| 20261205211407 | enforce_student_request_edit_windows_and_submission_validation |
| 20261205211443 | add_school_types_and_district_module_entitlements |
| 20261205211503 | separate_schedule_and_entitlement_write_policies |
| 20261205211813 | seed_weatherford_initial_campuses |
| 20261205212303 | allow_district_admin_manage_campus_schedule_configs |
| 20261205212825 | enforce_district_module_entitlements |
| 20261206024622 | enforce_module_entitlements_and_lock_anon_access |
| 20261206024702 | separate_student_portal_read_and_staff_write_entitlements |
| 20261206024738 | harden_postgres_default_privileges |
| 20261206024830 | enforce_student_campus_referential_integrity |

## Required recovery procedure

1. Locate the original SQL migration files in the source branch, local project history, backups, or the person/tool that authored them. Do not infer SQL bodies from migration names.
2. If the original files cannot be recovered, create a documented schema baseline from the live database catalog. The baseline must include extensions, enums/domains, tables, columns/defaults, constraints, indexes, sequences, views, functions and their owners/security settings, triggers, RLS enable/force state, every policy, grants/default privileges, and required seed/configuration data. Exclude all real student/person data.
3. Review the baseline independently and compare it against a clean temporary Supabase project. Do not generate a baseline by blindly replaying the live migration history or copying live records.
4. Apply the baseline and subsequent migrations to a clean staging project. Confirm that a second clean rebuild produces the same schema and security state.
5. Run authenticated role-session tests before considering any merge or student-data import.

## Current remediation migration

`20261207090000_close_admin_progress_and_directory_gaps.sql` contains additional fixes based on the live catalog and PR #15 source. It depends on the multi-district schema and helper functions, so it must not be treated as a standalone bootstrap or applied until the migration history is restored and validated on staging.

## Safety gates

- Do not load student PII into the demo or staging fixtures.
- Use synthetic accounts and synthetic student records for authorization tests.
- Do not apply this remediation migration directly to the existing live Weatherford database yet.
- Do not merge PR #15 or deploy production until clean-install, role-session, and application tests pass.
