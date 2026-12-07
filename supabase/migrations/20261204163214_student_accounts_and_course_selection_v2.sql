
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS student_email text,
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS students_auth_user_id_unique ON public.students(auth_user_id) WHERE auth_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS students_student_email_unique ON public.students(lower(student_email)) WHERE student_email IS NOT NULL AND btrim(student_email) <> '';

CREATE OR REPLACE FUNCTION private.is_student_self(p_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.students s WHERE s.id=p_student_id AND s.auth_user_id=(SELECT auth.uid()) AND s.is_active=true AND coalesce(s.status,'active') NOT IN ('inactive','deactivated','graduated','archived'));
$function$;

CREATE OR REPLACE FUNCTION private.is_student_in_school(p_school_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.students s WHERE s.school_id=p_school_id AND s.auth_user_id=(SELECT auth.uid()) AND s.is_active=true AND coalesce(s.status,'active') NOT IN ('inactive','deactivated','graduated','archived'));
$function$;

CREATE OR REPLACE FUNCTION private.can_access_student(p_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
 SELECT private.is_platform_admin() OR private.is_student_self(p_student_id)
 OR EXISTS (SELECT 1 FROM public.students s WHERE s.id=p_student_id AND (
   private.is_school_admin(s.school_id) OR private.is_student_case_manager(s.id)
   OR private.is_assigned_data_entry(s.id) OR private.has_school_access(s.school_id,'scheduler')
   OR private.has_school_access(s.school_id,'course_planning')
 ));
$function$;

CREATE OR REPLACE FUNCTION public.claim_student_account()
RETURNS TABLE(student_id uuid, school_id uuid, student_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
 v_user_id uuid := auth.uid();
 v_email text := lower(coalesce(auth.jwt()->>'email',''));
 v_student public.students%ROWTYPE;
BEGIN
 IF v_user_id IS NULL OR v_email='' THEN RAISE EXCEPTION 'A verified signed-in account is required'; END IF;
 SELECT s.* INTO v_student FROM public.students s
 WHERE lower(s.student_email)=v_email AND s.is_active=true
 AND coalesce(s.status,'active') NOT IN ('inactive','deactivated','graduated','archived') LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'No active student record matches this Google account. Contact your school office.'; END IF;
 IF v_student.auth_user_id IS NOT NULL AND v_student.auth_user_id<>v_user_id THEN
   RAISE EXCEPTION 'This student record is already linked to another account. Contact your school office.';
 END IF;
 UPDATE public.students SET auth_user_id=v_user_id, student_email=v_email, updated_at=now()
 WHERE id=v_student.id AND (auth_user_id IS NULL OR auth_user_id=v_user_id);
 RETURN QUERY SELECT v_student.id,v_student.school_id,v_student.name;
END;
$function$;
REVOKE ALL ON FUNCTION public.claim_student_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_student_account() TO authenticated;

CREATE TABLE IF NOT EXISTS public.course_selection_windows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
 school_year text NOT NULL, title text NOT NULL DEFAULT 'Course Selection', opens_at timestamptz, closes_at timestamptz,
 is_open boolean NOT NULL DEFAULT false, allow_parent_review boolean NOT NULL DEFAULT true,
 elective_choices_allowed integer NOT NULL DEFAULT 6 CHECK(elective_choices_allowed BETWEEN 1 AND 20),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,school_year)
);
CREATE TABLE IF NOT EXISTS public.student_course_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
 student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
 window_id uuid NOT NULL REFERENCES public.course_selection_windows(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','under_review','approved','returned','scheduled')),
 student_notes text, counselor_notes text, reviewed_by uuid REFERENCES auth.users(id), reviewed_at timestamptz,
 submitted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(student_id,window_id), UNIQUE(id,school_id)
);
CREATE TABLE IF NOT EXISTS public.student_course_request_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES public.student_course_requests(id) ON DELETE CASCADE,
 school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
 course_offering_id uuid NOT NULL REFERENCES public.course_offerings(id) ON DELETE RESTRICT,
 choice_type text NOT NULL DEFAULT 'elective' CHECK(choice_type IN ('required','elective','alternate')),
 preference_rank integer NOT NULL DEFAULT 1 CHECK(preference_rank>0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(request_id,course_offering_id)
);

ALTER TABLE public.course_selection_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_course_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_course_request_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_selection_windows_read_scoped ON public.course_selection_windows;
CREATE POLICY course_selection_windows_read_scoped ON public.course_selection_windows FOR SELECT TO authenticated
 USING(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning') OR private.is_student_in_school(school_id));
DROP POLICY IF EXISTS course_selection_windows_admin_write ON public.course_selection_windows;
CREATE POLICY course_selection_windows_admin_write ON public.course_selection_windows FOR ALL TO authenticated
 USING(private.is_school_admin(school_id)) WITH CHECK(private.is_school_admin(school_id));

DROP POLICY IF EXISTS student_course_requests_read_scoped ON public.student_course_requests;
CREATE POLICY student_course_requests_read_scoped ON public.student_course_requests FOR SELECT TO authenticated
 USING(private.is_student_self(student_id) OR private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'));
DROP POLICY IF EXISTS student_course_requests_student_insert ON public.student_course_requests;
CREATE POLICY student_course_requests_student_insert ON public.student_course_requests FOR INSERT TO authenticated
 WITH CHECK(private.is_student_self(student_id) AND status='draft' AND EXISTS(
  SELECT 1 FROM public.course_selection_windows w WHERE w.id=window_id AND w.school_id=student_course_requests.school_id
  AND w.is_open=true AND (w.opens_at IS NULL OR w.opens_at<=now()) AND (w.closes_at IS NULL OR w.closes_at>=now())
 ));
DROP POLICY IF EXISTS student_course_requests_staff_update ON public.student_course_requests;
CREATE POLICY student_course_requests_staff_update ON public.student_course_requests FOR UPDATE TO authenticated
 USING(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'))
 WITH CHECK(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'));

DROP POLICY IF EXISTS student_course_items_read_scoped ON public.student_course_request_items;
CREATE POLICY student_course_items_read_scoped ON public.student_course_request_items FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.student_course_requests r WHERE r.id=request_id AND
  (private.is_student_self(r.student_id) OR private.is_school_admin(r.school_id) OR private.has_school_access(r.school_id,'course_planning'))));
DROP POLICY IF EXISTS student_course_items_student_insert ON public.student_course_request_items;
CREATE POLICY student_course_items_student_insert ON public.student_course_request_items FOR INSERT TO authenticated
 WITH CHECK(EXISTS(
  SELECT 1 FROM public.student_course_requests r
  JOIN public.course_selection_windows w ON w.id=r.window_id
  JOIN public.course_offerings o ON o.id=student_course_request_items.course_offering_id AND o.school_id=r.school_id
  WHERE r.id=student_course_request_items.request_id AND r.school_id=student_course_request_items.school_id
  AND private.is_student_self(r.student_id) AND w.is_open=true
  AND (w.opens_at IS NULL OR w.opens_at<=now()) AND (w.closes_at IS NULL OR w.closes_at>=now()) AND o.is_active=true
 ));
DROP POLICY IF EXISTS student_course_items_student_update ON public.student_course_request_items;
CREATE POLICY student_course_items_student_update ON public.student_course_request_items FOR UPDATE TO authenticated
 USING(EXISTS(SELECT 1 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
  WHERE r.id=student_course_request_items.request_id AND private.is_student_self(r.student_id)
  AND w.is_open=true AND (w.closes_at IS NULL OR w.closes_at>=now())))
 WITH CHECK(EXISTS(
  SELECT 1 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
  JOIN public.course_offerings o ON o.id=student_course_request_items.course_offering_id AND o.school_id=r.school_id
  WHERE r.id=student_course_request_items.request_id AND r.school_id=student_course_request_items.school_id
  AND private.is_student_self(r.student_id) AND w.is_open=true
  AND (w.closes_at IS NULL OR w.closes_at>=now()) AND o.is_active=true
 ));
DROP POLICY IF EXISTS student_course_items_student_delete ON public.student_course_request_items;
CREATE POLICY student_course_items_student_delete ON public.student_course_request_items FOR DELETE TO authenticated
 USING(EXISTS(SELECT 1 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
  WHERE r.id=student_course_request_items.request_id AND private.is_student_self(r.student_id)
  AND w.is_open=true AND (w.closes_at IS NULL OR w.closes_at>=now())));
DROP POLICY IF EXISTS student_course_items_staff_manage ON public.student_course_request_items;
CREATE POLICY student_course_items_staff_manage ON public.student_course_request_items FOR ALL TO authenticated
 USING(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'))
 WITH CHECK(private.is_school_admin(school_id) OR private.has_school_access(school_id,'course_planning'));

DROP POLICY IF EXISTS course_offerings_read_scoped ON public.course_offerings;
CREATE POLICY course_offerings_read_scoped ON public.course_offerings FOR SELECT TO authenticated
 USING(private.has_school_access(school_id,'scheduler') OR private.has_school_access(school_id,'course_planning')
 OR private.is_school_admin(school_id) OR private.is_student_in_school(school_id));

CREATE OR REPLACE FUNCTION public.submit_student_course_request(p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_student_id uuid;
BEGIN
 SELECT r.student_id INTO v_student_id FROM public.student_course_requests r
 JOIN public.course_selection_windows w ON w.id=r.window_id
 WHERE r.id=p_request_id AND r.status IN ('draft','submitted') AND w.is_open=true
 AND (w.opens_at IS NULL OR w.opens_at<=now()) AND (w.closes_at IS NULL OR w.closes_at>=now());
 IF v_student_id IS NULL OR NOT private.is_student_self(v_student_id) THEN
  RAISE EXCEPTION 'This course selection cannot be submitted by this account or the selection window is closed';
 END IF;
 UPDATE public.student_course_requests SET status='submitted',submitted_at=now(),updated_at=now() WHERE id=p_request_id;
 RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.submit_student_course_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_student_course_request(uuid) TO authenticated;
GRANT SELECT ON public.course_selection_windows,public.course_offerings TO authenticated;
GRANT SELECT,INSERT ON public.student_course_requests TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.student_course_request_items TO authenticated;
