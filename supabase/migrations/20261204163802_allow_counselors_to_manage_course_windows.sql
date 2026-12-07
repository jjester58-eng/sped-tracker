DROP POLICY IF EXISTS course_selection_windows_admin_write ON public.course_selection_windows;
CREATE POLICY course_selection_windows_admin_write ON public.course_selection_windows FOR ALL TO authenticated
USING(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'))
WITH CHECK(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'));