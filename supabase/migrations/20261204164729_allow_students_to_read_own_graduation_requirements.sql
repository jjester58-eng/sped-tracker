
DROP POLICY IF EXISTS graduation_plans_read_scoped ON public.graduation_plans;
CREATE POLICY graduation_plans_read_scoped ON public.graduation_plans FOR SELECT TO authenticated
USING(
 private.is_school_admin(school_id)
 OR private.has_school_access(school_id,'course_planning')
 OR EXISTS(SELECT 1 FROM public.student_graduation_progress sgp
  WHERE sgp.graduation_plan_id=graduation_plans.id AND private.is_student_self(sgp.student_id))
);
DROP POLICY IF EXISTS graduation_requirements_read_scoped ON public.graduation_requirements;
CREATE POLICY graduation_requirements_read_scoped ON public.graduation_requirements FOR SELECT TO authenticated
USING(
 EXISTS(SELECT 1 FROM public.graduation_plans gp
  WHERE gp.id=graduation_requirements.graduation_plan_id
  AND (private.is_school_admin(gp.school_id) OR private.has_school_access(gp.school_id,'course_planning')
   OR EXISTS(SELECT 1 FROM public.student_graduation_progress sgp
    WHERE sgp.graduation_plan_id=gp.id AND private.is_student_self(sgp.student_id))))
);
