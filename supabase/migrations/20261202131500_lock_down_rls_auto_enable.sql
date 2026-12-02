-- Remove public API execution rights from the internal event-trigger helper.
-- The event trigger itself continues to execute as its owner when DDL runs.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM anon;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM authenticated;
