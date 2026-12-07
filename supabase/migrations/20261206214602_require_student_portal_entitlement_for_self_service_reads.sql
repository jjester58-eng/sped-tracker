
CREATE OR REPLACE FUNCTION private.is_student_portal_self(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = p_student_id
      AND private.is_student_self(s.id)
      AND private.has_school_module_access_any(s.school_id, ARRAY[]::text[], 'student_portal')
  );
$function$;
REVOKE ALL ON FUNCTION private.is_student_portal_self(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_student_portal_self(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.can_access_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR private.is_student_portal_self(p_student_id)
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = p_student_id
        AND (private.is_school_admin(s.school_id) OR private.is_student_case_manager(s.id))
    );
$function$;

CREATE OR REPLACE FUNCTION private.can_access_progress_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR private.is_student_portal_self(p_student_id)
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = p_student_id
        AND (
          private.is_school_admin(s.school_id)
          OR private.is_student_case_manager(s.id)
          OR private.is_assigned_data_entry(s.id)
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.get_scheduling_student_directory()
RETURNS TABLE (id uuid, school_id uuid, name text, grade_level text, is_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT s.id, s.school_id, s.name, s.grade_level, s.is_active
  FROM public.students s
  WHERE private.is_student_portal_self(s.id)
    OR private.has_school_access(s.school_id, 'student_management')
    OR private.has_school_access(s.school_id, 'case_management')
    OR private.has_school_access(s.school_id, 'student_data')
    OR private.has_school_access(s.school_id, 'data_entry')
    OR private.has_school_access(s.school_id, 'scheduling')
    OR private.has_school_access(s.school_id, 'course_planning')
    OR private.has_school_access(s.school_id, 'graduation_tracking')
    OR private.has_school_access(s.school_id, 'inclusion');
$function$;
REVOKE ALL ON FUNCTION private.get_scheduling_student_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_scheduling_student_directory() TO authenticated;

DROP POLICY IF EXISTS graduation_plans_read_scoped ON public.graduation_plans;
CREATE POLICY graduation_plans_read_scoped
ON public.graduation_plans FOR SELECT TO authenticated
USING (
  private.is_school_admin(school_id)
  OR private.has_school_access(school_id, 'course_planning')
  OR EXISTS (
    SELECT 1 FROM public.student_graduation_progress sgp
    WHERE sgp.graduation_plan_id = graduation_plans.id
      AND private.is_student_portal_self(sgp.student_id)
  )
);

DROP POLICY IF EXISTS graduation_requirements_read_scoped ON public.graduation_requirements;
CREATE POLICY graduation_requirements_read_scoped
ON public.graduation_requirements FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.graduation_plans gp
    WHERE gp.id = graduation_requirements.graduation_plan_id
      AND (
        private.is_school_admin(gp.school_id)
        OR private.has_school_access(gp.school_id, 'course_planning')
        OR EXISTS (
          SELECT 1 FROM public.student_graduation_progress sgp
          WHERE sgp.graduation_plan_id = gp.id
            AND private.is_student_portal_self(sgp.student_id)
        )
      )
  )
);

DROP POLICY IF EXISTS student_course_items_read_scoped ON public.student_course_request_items;
CREATE POLICY student_course_items_read_scoped
ON public.student_course_request_items FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.student_course_requests r
    WHERE r.id = student_course_request_items.request_id
      AND (
        private.is_student_portal_self(r.student_id)
        OR private.is_school_admin(r.school_id)
        OR private.has_school_access(r.school_id, 'course_planning')
      )
  )
);

DROP POLICY IF EXISTS student_course_items_student_delete ON public.student_course_request_items;
CREATE POLICY student_course_items_student_delete
ON public.student_course_request_items FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.student_course_requests r
    JOIN public.course_selection_windows w ON w.id = r.window_id
    WHERE r.id = student_course_request_items.request_id
      AND r.status IN ('draft', 'returned')
      AND private.is_student_portal_self(r.student_id)
      AND w.is_open = true
      AND (w.opens_at IS NULL OR w.opens_at <= now())
      AND (w.closes_at IS NULL OR w.closes_at >= now())
  )
);

DROP POLICY IF EXISTS student_course_items_student_insert ON public.student_course_request_items;
CREATE POLICY student_course_items_student_insert
ON public.student_course_request_items FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.student_course_requests r
    JOIN public.course_selection_windows w ON w.id = r.window_id
    JOIN public.course_offerings o
      ON o.id = student_course_request_items.course_offering_id
     AND o.school_id = r.school_id
    WHERE r.id = student_course_request_items.request_id
      AND r.school_id = student_course_request_items.school_id
      AND r.status IN ('draft', 'returned')
      AND private.is_student_portal_self(r.student_id)
      AND w.school_id = r.school_id
      AND w.is_open = true
      AND (w.opens_at IS NULL OR w.opens_at <= now())
      AND (w.closes_at IS NULL OR w.closes_at >= now())
      AND o.is_active = true
  )
);

DROP POLICY IF EXISTS student_course_items_student_update ON public.student_course_request_items;
CREATE POLICY student_course_items_student_update
ON public.student_course_request_items FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.student_course_requests r
    JOIN public.course_selection_windows w ON w.id = r.window_id
    WHERE r.id = student_course_request_items.request_id
      AND r.status IN ('draft', 'returned')
      AND private.is_student_portal_self(r.student_id)
      AND w.is_open = true
      AND (w.opens_at IS NULL OR w.opens_at <= now())
      AND (w.closes_at IS NULL OR w.closes_at >= now())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.student_course_requests r
    JOIN public.course_selection_windows w ON w.id = r.window_id
    JOIN public.course_offerings o
      ON o.id = student_course_request_items.course_offering_id
     AND o.school_id = r.school_id
    WHERE r.id = student_course_request_items.request_id
      AND r.school_id = student_course_request_items.school_id
      AND r.status IN ('draft', 'returned')
      AND private.is_student_portal_self(r.student_id)
      AND w.school_id = r.school_id
      AND w.is_open = true
      AND (w.opens_at IS NULL OR w.opens_at <= now())
      AND (w.closes_at IS NULL OR w.closes_at >= now())
      AND o.is_active = true
  )
);

DROP POLICY IF EXISTS student_course_requests_read_scoped ON public.student_course_requests;
CREATE POLICY student_course_requests_read_scoped
ON public.student_course_requests FOR SELECT TO authenticated
USING (
  private.is_student_portal_self(student_id)
  OR private.is_school_admin(school_id)
  OR private.has_school_access(school_id, 'course_planning')
);

DROP POLICY IF EXISTS student_course_requests_student_insert ON public.student_course_requests;
CREATE POLICY student_course_requests_student_insert
ON public.student_course_requests FOR INSERT TO authenticated
WITH CHECK (
  private.is_student_portal_self(student_id)
  AND status = 'draft'
  AND EXISTS (
    SELECT 1 FROM public.course_selection_windows w
    WHERE w.id = student_course_requests.window_id
      AND w.school_id = student_course_requests.school_id
      AND w.is_open = true
      AND (w.opens_at IS NULL OR w.opens_at <= now())
      AND (w.closes_at IS NULL OR w.closes_at >= now())
  )
);
