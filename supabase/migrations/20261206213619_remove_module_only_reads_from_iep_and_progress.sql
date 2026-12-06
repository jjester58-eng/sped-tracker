-- Sensitive IEP goals and progress notes must use student-level access policies.
-- Entitlement-only permissive policies bypass caseload and release checks because
-- PostgreSQL combines permissive policies with OR.
DROP POLICY IF EXISTS entitlement_gate_goals_read ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_weekly_progress ON public.weekly_progress;
