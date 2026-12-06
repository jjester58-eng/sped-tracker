-- Goal writes are limited by the scoped case-manager and school-admin policies.
-- Module-only policies would let every member with case_management write any goal
-- in the school because permissive policies are OR-combined.
DROP POLICY IF EXISTS entitlement_gate_goals_insert ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_goals_update ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_goals_delete ON public.goals;
