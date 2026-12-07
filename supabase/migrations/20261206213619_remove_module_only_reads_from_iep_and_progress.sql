
-- Sensitive IEP goals and progress notes must use student-level access policies.
-- These entitlement-only ALL/SELECT policies were permissive and bypassed caseload
-- and case-manager release checks because permissive RLS policies are OR-combined.
DROP POLICY IF EXISTS entitlement_gate_goals_read ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_weekly_progress ON public.weekly_progress;
