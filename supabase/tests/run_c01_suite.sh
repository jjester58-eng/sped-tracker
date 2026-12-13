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
  "c01_reference_tenancy.sql|CREATE OR REPLACE FUNCTION private.unbound_tenant_references(p_apply_exceptions boolean DEFAULT true) RETURNS TABLE (child text, col text, parent text, tenant_col text, problem text) LANGUAGE sql STABLE SET search_path = '' AS \$m\$ SELECT NULL::text, NULL::text, NULL::text, NULL::text, NULL::text WHERE false \$m\$"
  # guard: ignore NOT VALID keys
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND r1.valid##g"
  # guard: unordered containment (old behaviour)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND r1.pk = q.pk##g;s#AND pta.attnum = r2.pk##g"
  # guard: drop rule M1 (tenant column mapping)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND NOT coalesce(#AND false AND NOT coalesce(#"
  # guard: drop rule M2 (non-tenant onto tenant)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE c_tenant IS NULL AND p_tenant IS NOT NULL AND p_root IS NULL#WHERE false#"
  # guard: drop rule N1 (nullable MATCH SIMPLE)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND (r1.matchtype = 'f' OR (#AND (true OR (#"
  # guard: scan public only
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND n.nspname <> 'information_schema'#AND n.nspname = 'public'#"
  # guard: drop rule B2 (district child to campus parent)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND p_school AND NOT c_school AND c_district AND NOT p_district#AND false#"
  # guard: drop rule B3 (campus child to district parent)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND p_district AND NOT p_school AND NOT c_district AND (c_school)#AND false#"
  # guard: drop rule B5 (untenanted child)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#FROM refs WHERE NOT c_school AND NOT c_district#FROM refs WHERE false#"
  # guard: drop rule T1 (tenant-like column)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND a.atttypid = 'uuid'::regtype#AND false#"
  # guard: drop binding check
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE NOT bound OR NOT bound_not_null#WHERE false#"
  # guard: seed only from single-column keys
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE p_tenanted#WHERE p_tenanted AND con IN (SELECT oid FROM pg_catalog.pg_constraint WHERE cardinality(conkey) = 1)#"
  # guard: treat NULL mapping as allowed (pre-fix bug)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#OR (p_root IS NULL AND p_tenant IS NOT DISTINCT FROM c_tenant),#OR (p_root IS NULL AND p_tenant = c_tenant),#;s#          false)#          true)#"
  # guard (5A.2): B-1 revert N1 to the tenant-column-only check (rule (a) alone)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND (r1.matchtype = 'f' OR (#AND (r1.matchtype = 'f' OR cta.attnotnull OR (#"
  # guard (5A.2): B-3 exceptions ignore the tenant column
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND e.tenant_col IS NOT DISTINCT FROM r.tenant_col##"
  # guard (5A.2): X01 drop B4 non-tenant column into a root
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#FROM refs WHERE p_root IS NOT NULL AND c_tenant IS NULL AND (c_school OR c_district)#FROM refs WHERE false#"
  # guard (5A.2): X02 drop B4 district binding for school_id -> schools.id
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#FROM refs WHERE p_root = 'schools' AND c_tenant = 'school_id' AND c_district#FROM refs WHERE false#"
  # guard (5A.2): X04 drop the district binding (B1/B2/B3)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#FROM refs WHERE p_root IS NULL AND c_tenant IS NULL AND p_district AND c_district#FROM refs WHERE false#"
  # guard (5A.2): X05 binding key may point at any parent
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE r1.crel = q.crel AND r1.prel = q.prel AND r1.valid#WHERE r1.crel = q.crel AND r1.valid#g"
  # guard (5A.2): X06 exceptions match child and column only
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND e.parent IS NOT DISTINCT FROM r.parent##;s#AND e.tenant_col IS NOT DISTINCT FROM r.tenant_col##;s#AND e.problem = r.problem))#))#"
  # guard (5A.2): X07 M1 accepts any mapping into a root
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#(p_root = 'schools'   AND ((c_tenant = 'school_id' AND pname = 'id') OR (c_tenant = 'district_id' AND pname = 'district_id')))#(p_root IS NOT NULL)#"
  # guard (5A.2): X08 T1 recognises only campus
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#(campus|school|district|tenant)#(campus)#"
  # guard (5A.2): X09 school_id -> schools.id never treated as a reference
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND (c_tenant IS NULL OR (p_root = 'schools' AND c_tenant = 'school_id' AND pname = 'id'))#AND c_tenant IS NULL#"
  # guard (5A.2): X10 skip partitioned tables
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#c.relkind IN ('r', 'p')#c.relkind IN ('r')#"
  # guard (5A.2): X12 M2 only for school_id
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE c_tenant IS NULL AND p_tenant IS NOT NULL AND p_root IS NULL#WHERE c_tenant IS NULL AND p_tenant = 'school_id' AND p_root IS NULL#"
  # guard (5A.2): X13 M1 district-root branch accepts any column
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#OR (p_root = 'districts' AND c_tenant = 'district_id' AND pname = 'id')#OR (p_root = 'districts')#"
  # guard (5A.2): X14 (adapted) exceptions ignore the problem text
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#AND e.problem = r.problem))#))#"
  # guard (5A.3): 5A.3 drop rule (a): nullable binding tenant column allowed
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#^\( *\)cta.attnotnull\$#\1true#"
  # guard (5A.3): 5A.3 no fail-closed fallback for unclassifiable parents
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#EXISTS (SELECT 1 FROM unclassified u WHERE u.rel = q.prel)#false#"
  # guard (5A.3): 5A.3 INCLUDE columns counted as key attributes
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE u.n <= i.indnkeyatts#WHERE true#"
  # guard (5A.3): 5A.3 expression unique indexes ignored
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#OR EXISTS (SELECT 1 FROM uidx u WHERE u.rel = r.oid AND 0 = ANY (u.keyatts))##"
  # guard (5A.3): 5A.3 only the primary key is identity
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE (u.is_pk OR NOT (u.keyatts @> pk.keyatts))#WHERE u.is_pk#"
  # guard (5A.3): 5A.3 partial unique indexes excluded
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#^\( *\)WHERE i.indisunique\$#\1WHERE i.indisunique AND i.indpred IS NULL#"
  # guard (5A.3): 5A.3 every unique key is identity (superset filter removed)
  "c01_reference_tenancy.sql|@sed private.unbound_tenant_references(boolean) :: s#WHERE (u.is_pk OR NOT (u.keyatts @> pk.keyatts))#WHERE true#"
)

echo "== Mutation checks (each protection removed in turn must make its suite fail)"
survivors=0
incidental=0

# Pre-Round-5A mutations that the suites catch only through an unrelated
# error (Round 5A.1 review R-9; identical at 68a0dc5). Listed explicitly so they
# are reported, not silently counted as caught. Fixing them is out of scope.
KNOWN_INCIDENTAL=(
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.case_managers"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.data_entry_people"
  "c01_record_district_immutability.sql|DROP TRIGGER zz_enforce_record_tenancy ON public.district_module_entitlements"
  "c01_record_district_immutability.sql|REVOKE EXECUTE ON FUNCTION private.get_scheduling_student_directory() FROM authenticated"
  "c01_membership_invitations.sql|DROP TRIGGER prepare_district_invitation ON public.district_invitations"
  "c01_membership_invitations.sql|CREATE OR REPLACE FUNCTION private.find_district_member_by_email(p_school_id uuid, p_email text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS \$m\$ SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)) LIMIT 1 \$m\$"
)
for entry in "${MUTATIONS[@]}"; do
  suite="${entry%%|*}"
  mutation="${entry#*|}"

  # "@sed <function signature> :: <sed script>" rewrites the live definition of
  # one function with sed. The rewrite must actually change the definition.
  if [[ "$mutation" == "@sed "* ]]; then
    spec="${mutation#@sed }"
    fn="${spec%% :: *}"
    script="${spec#* :: }"
    original=$(psql "$DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "SELECT pg_get_functiondef('$fn'::regprocedure)")
    mutated=$(printf '%s\n' "$original" | sed "$script")
    if [ "$original" == "$mutated" ]; then
      echo "ERROR sed mutation changed nothing: $fn :: $script" >&2
      exit 1
    fi
    mutation="$mutated"
  fi

  # The mutation itself must apply cleanly, otherwise a failure proves nothing.
  if ! psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "BEGIN" -c "$mutation" -c "ROLLBACK" >/dev/null; then
    echo "ERROR mutation does not apply: $mutation" >&2
    exit 1
  fi

  if out=$(psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "BEGIN" -c "$mutation" -f "$suite" 2>&1 >/dev/null); then
    echo "SURVIVED  [$suite] ${entry#*|}" >&2
    survivors=$((survivors + 1))
    continue
  fi
  # A mutation counts as caught only if the suite failed on one of its own
  # "C01 FAIL:" assertions, not on an unrelated SQL error.
  reason=$(printf '%s\n' "$out" | grep -m1 'ERROR' | sed 's/^psql:[^ ]* //; s/^ERROR: *//' | cut -c1-200)
  label=$(printf '%s' "${entry#*|}" | head -c 140 | tr '\n' ' ')
  if [[ "$reason" == "C01 FAIL:"* ]]; then
    echo "caught    [$suite] $label"
    echo "            -> $reason"
  elif printf '%s\n' "${KNOWN_INCIDENTAL[@]}" | grep -Fxq -- "$entry"; then
    echo "incidental (known, pre-Round-5A R-9) [$suite] $label"
    echo "            -> $reason"
  else
    echo "INCIDENTAL [$suite] $label" >&2
    echo "            -> $reason" >&2
    incidental=$((incidental + 1))
  fi
done

if [ "$survivors" -ne 0 ] || [ "$incidental" -ne 0 ]; then
  echo "$survivors mutation(s) survived and $incidental were caught only by an unrelated error: those protections are not proven." >&2
  exit 1
fi
echo "All ${#MUTATIONS[@]} mutations caught (${#KNOWN_INCIDENTAL[@]} of them only incidentally, listed above as known pre-Round-5A R-9 cases)."
