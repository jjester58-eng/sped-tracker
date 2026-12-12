-- R4-01: graduation requirements carry their campus explicitly.
--
-- graduation_requirements had no school_id: its tenant came only through
-- graduation_plan_id, so the N-1 tenancy trigger never attached to it and a
-- user who administers two districts could re-point a requirement from a
-- District A plan to a District B plan with a plain UPDATE.
--
-- This migration:
--   1. adds UNIQUE (id, school_id) to graduation_plans so it can be the target
--      of a composite foreign key;
--   2. adds graduation_requirements.school_id, derived from the requirement's
--      own plan (a new column, not a rewrite of existing values);
--   3. binds (graduation_plan_id, school_id) to graduation_plans (id, school_id),
--      so a requirement can only point at a plan on its own campus, on INSERT
--      and on UPDATE, for every role including service_role;
--   4. fills school_id from the plan on INSERT when the caller omits it, so
--      existing callers keep working;
--   5. attaches the N-1 zz_enforce_record_tenancy trigger, so school_id itself
--      can never change.
--
-- Local disposable databases only for testing. Run
-- docs/security/R5A_REFERENCE_PREFLIGHT.sql (read-only) before applying to any
-- hosted project.

ALTER TABLE public.graduation_plans
  ADD CONSTRAINT graduation_plans_id_school_id_key UNIQUE (id, school_id);

ALTER TABLE public.graduation_requirements
  ADD COLUMN school_id uuid;

-- Derive the campus of every existing requirement from its own plan. The
-- requirement's plan is not changed. graduation_plan_id is NOT NULL with a
-- validated foreign key, so every row resolves.
UPDATE public.graduation_requirements r
   SET school_id = p.school_id
  FROM public.graduation_plans p
 WHERE p.id = r.graduation_plan_id;

DO $check$
BEGIN
  IF EXISTS (SELECT 1 FROM public.graduation_requirements WHERE school_id IS NULL) THEN
    RAISE EXCEPTION 'R4-01: some graduation requirements could not be matched to a plan campus; nothing was changed';
  END IF;
END
$check$;

ALTER TABLE public.graduation_requirements
  ALTER COLUMN school_id SET NOT NULL;

ALTER TABLE public.graduation_requirements
  ADD CONSTRAINT graduation_requirements_plan_school_fkey
  FOREIGN KEY (graduation_plan_id, school_id)
  REFERENCES public.graduation_plans (id, school_id)
  ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS graduation_requirements_plan_school_idx
  ON public.graduation_requirements (graduation_plan_id, school_id);

-- Callers (and older clients) do not send school_id. Fill it from the plan the
-- caller can see. This runs as the caller (no SECURITY DEFINER): a plan the
-- caller cannot read leaves school_id NULL and the insert fails closed on the
-- NOT NULL constraint. A caller that does send school_id gets no help: the
-- composite foreign key decides.
CREATE OR REPLACE FUNCTION private.fill_graduation_requirement_school()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $fn$
BEGIN
  IF NEW.school_id IS NULL THEN
    SELECT p.school_id INTO NEW.school_id
      FROM public.graduation_plans p
     WHERE p.id = NEW.graduation_plan_id;
  END IF;
  RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION private.fill_graduation_requirement_school() FROM PUBLIC;

DROP TRIGGER IF EXISTS fill_graduation_requirement_school ON public.graduation_requirements;
CREATE TRIGGER fill_graduation_requirement_school
  BEFORE INSERT ON public.graduation_requirements
  FOR EACH ROW EXECUTE FUNCTION private.fill_graduation_requirement_school();

-- school_id is now immutable like every other tenant column (N-1). A change of
-- graduation_plan_id keeps the old school_id, so the composite foreign key
-- refuses any plan on another campus.
DROP TRIGGER IF EXISTS zz_enforce_record_tenancy ON public.graduation_requirements;
CREATE TRIGGER zz_enforce_record_tenancy
  BEFORE UPDATE ON public.graduation_requirements
  FOR EACH ROW EXECUTE FUNCTION private.enforce_record_tenancy();
