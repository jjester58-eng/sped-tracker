-- Older deployments may have created this helper outside the canonical
-- migration chain. Lock it down when present, but keep clean rebuilds valid
-- when the function was never created.
DO $migration$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$migration$;
