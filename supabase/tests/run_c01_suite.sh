#!/usr/bin/env bash
# Runs the C-01 security regression suite and its mutation checks.
#
# Usage: DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres supabase/tests/run_c01_suite.sh
#
# Local disposable databases only. Every test file wraps itself in a
# transaction and rolls back; every mutation is applied inside an open
# transaction in the same session and is rolled back with it, so nothing
# persists.
set -euo pipefail

: "${DB_URL:?DB_URL must point at a disposable local database}"
case "$DB_URL" in
  *127.0.0.1*|*localhost*) ;;
  *) echo "Refusing to run: DB_URL is not a local database." >&2; exit 1 ;;
esac

cd "$(dirname "$0")"
export PGOPTIONS='-c client_min_messages=error'

TESTS=(
  c01_cross_district_isolation.sql
  c01_record_district_immutability.sql
  c01_membership_invitations.sql
  c01_platform_admin_identity.sql
  c01_reference_tenancy.sql
)

echo "== C-01 regression suites"
for t in "${TESTS[@]}"; do
  if psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$t" >/dev/null; then
    echo "PASS  $t"
  else
    echo "FAIL  $t" >&2
    exit 1
  fi
done

# Each mutation removes or weakens exactly one protection. The named suite must
# FAIL with the mutation in place; a suite that still passes means the
# protection is untested.
MUTATIONS=(
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.goals"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.weekly_progress"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.meetings"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.students"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.teachers"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.case_managers"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.data_entry_people"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.user_memberships"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.district_module_entitlements"
  "c01_record_district_immutability.sql|DROP TRIGGER prevent_school_district_transfer ON public.schools"
  "c01_record_district_immutability.sql|DROP TRIGGER prevent_membership_district_reassignment ON public.user_memberships"
  "c01_record_district_immutability.sql|DROP TRIGGER prevent_membership_user_reassignment ON public.user_memberships"
  "c01_record_district_immutability.sql|REVOKE EXECUTE ON FUNCTION private.get_scheduling_student_directory() FROM authenticated"
  "c01_membership_invitations.sql|DROP TRIGGER prevent_membership_user_reassignment ON public.user_memberships"
  "c01_membership_invitations.sql|DROP TRIGGER require_directory_user_is_district_member ON public.case_managers"
  "c01_membership_invitations.sql|DROP TRIGGER require_directory_user_is_district_member ON public.teachers"
  "c01_membership_invitations.sql|DROP TRIGGER membership_audit_events_append_only ON public.membership_audit_events"
  "c01_membership_invitations.sql|DROP TRIGGER prepare_district_invitation ON public.district_invitations"
  "c01_membership_invitations.sql|DROP TRIGGER audit_membership_change ON public.user_memberships"
  "c01_membership_invitations.sql|ALTER POLICY memberships_school_admin_manage ON public.user_memberships WITH CHECK (school_id IS NOT NULL AND private.is_campus_admin(school_id) AND role NOT IN ('district_admin','school_admin'))"
  "c01_membership_invitations.sql|CREATE OR REPLACE FUNCTION private.find_district_member_by_email(p_school_id uuid, p_email text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS \$m\$ SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)) LIMIT 1 \$m\$"
  "c01_membership_invitations.sql|CREATE OR REPLACE FUNCTION private.is_existing_district_member(p_user_id uuid, p_district_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS \$m\$ SELECT true \$m\$"
  "c01_platform_admin_identity.sql|CREATE OR REPLACE FUNCTION private.is_platform_admin_user(p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS \$m\$ SELECT EXISTS (SELECT 1 FROM auth.users u JOIN public.platform_admin_allowlist a ON lower(a.email) = lower(u.email) WHERE u.id = p_user_id AND a.active) \$m\$"
  "c01_cross_district_isolation.sql|ALTER TABLE public.user_memberships DROP CONSTRAINT user_memberships_school_district_fkey"
  "c01_cross_district_isolation.sql|ALTER TABLE public.students DROP CONSTRAINT students_case_manager_school_fkey"
  # R4-01 / R4-02 reference keys (and the two N-4 keys, untested before R5A).
  "c01_reference_tenancy.sql|ALTER TABLE public.classes DROP CONSTRAINT classes_class_period_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.classes DROP CONSTRAINT classes_data_entry_person_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.data_entry_assignments DROP CONSTRAINT data_entry_assignments_class_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.data_entry_assignments DROP CONSTRAINT data_entry_assignments_person_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.goals DROP CONSTRAINT goals_class_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.weekly_progress DROP CONSTRAINT weekly_progress_goal_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.weekly_progress DROP CONSTRAINT weekly_progress_class_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.weekly_progress DROP CONSTRAINT weekly_progress_entered_by_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.master_schedule_entries DROP CONSTRAINT master_schedule_entries_teacher_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.master_schedule_entries DROP CONSTRAINT master_schedule_entries_class_period_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.inclusion_assignments DROP CONSTRAINT inclusion_assignments_schedule_entry_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.inclusion_assignments DROP CONSTRAINT inclusion_assignments_teacher_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.inclusion_assignments DROP CONSTRAINT inclusion_assignments_class_period_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_schedule_entries DROP CONSTRAINT student_schedule_entries_class_period_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_schedule_entries DROP CONSTRAINT student_schedule_entries_offering_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_schedule_entries DROP CONSTRAINT student_schedule_entries_master_entry_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_schedule_entries DROP CONSTRAINT student_schedule_entries_teacher_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_course_requests DROP CONSTRAINT student_course_requests_window_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_course_request_items DROP CONSTRAINT student_course_request_items_request_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_course_request_items DROP CONSTRAINT student_course_request_items_offering_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_graduation_progress DROP CONSTRAINT student_graduation_progress_plan_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.graduation_requirements DROP CONSTRAINT graduation_requirements_plan_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_course_history DROP CONSTRAINT student_course_history_repeat_of_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.student_enrollments DROP CONSTRAINT student_enrollments_reentry_of_school_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.district_ai_usage DROP CONSTRAINT district_ai_usage_school_district_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.district_invitations DROP CONSTRAINT district_invitations_membership_district_fkey"
  "c01_reference_tenancy.sql|ALTER TABLE public.district_invitations DROP CONSTRAINT district_invitations_membership_school_fkey"
  "c01_reference_tenancy.sql|DROP TRIGGER fill_graduation_requirement_school ON public.graduation_requirements"
  "c01_reference_tenancy.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.graduation_requirements"
  "c01_reference_tenancy.sql|CREATE OR REPLACE FUNCTION private.unbound_tenant_references() RETURNS TABLE (child text, col text, parent text, tenant_col text) LANGUAGE sql STABLE SET search_path = '' AS \$m\$ SELECT NULL::text, NULL::text, NULL::text, NULL::text WHERE false \$m\$"
)

echo "== Mutation checks (each protection removed in turn must make its suite fail)"
survivors=0
for entry in "${MUTATIONS[@]}"; do
  suite="${entry%%|*}"
  mutation="${entry#*|}"

  # The mutation itself must apply cleanly, otherwise a failure proves nothing.
  if ! psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "BEGIN" -c "$mutation" -c "ROLLBACK" >/dev/null; then
    echo "ERROR mutation does not apply: $mutation" >&2
    exit 1
  fi

  if psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "BEGIN" -c "$mutation" -f "$suite" >/dev/null 2>&1; then
    echo "SURVIVED  [$suite] $mutation" >&2
    survivors=$((survivors + 1))
  else
    echo "caught    [$suite] ${mutation:0:110}"
  fi
done

if [ "$survivors" -ne 0 ]; then
  echo "$survivors mutation(s) survived: those protections are not tested." >&2
  exit 1
fi
echo "All ${#MUTATIONS[@]} mutations caught."
