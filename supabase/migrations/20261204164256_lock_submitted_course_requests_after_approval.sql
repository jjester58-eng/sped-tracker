
DROP POLICY IF EXISTS student_course_items_student_insert ON public.student_course_request_items;
CREATE POLICY student_course_items_student_insert ON public.student_course_request_items FOR INSERT TO authenticated
WITH CHECK(EXISTS(
 SELECT 1 FROM public.student_course_requests r
 JOIN public.course_selection_windows w ON w.id=r.window_id
 JOIN public.course_offerings o ON o.id=student_course_request_items.course_offering_id AND o.school_id=r.school_id
 WHERE r.id=student_course_request_items.request_id AND r.school_id=student_course_request_items.school_id
 AND r.status IN ('draft','submitted')
 AND private.is_student_self(r.student_id) AND w.is_open=true
 AND (w.opens_at IS NULL OR w.opens_at<=now()) AND (w.closes_at IS NULL OR w.closes_at>=now()) AND o.is_active=true
));

DROP POLICY IF EXISTS student_course_items_student_update ON public.student_course_request_items;
CREATE POLICY student_course_items_student_update ON public.student_course_request_items FOR UPDATE TO authenticated
USING(EXISTS(SELECT 1 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
 WHERE r.id=student_course_request_items.request_id AND r.status IN ('draft','submitted')
 AND private.is_student_self(r.student_id) AND w.is_open=true
 AND (w.closes_at IS NULL OR w.closes_at>=now())))
WITH CHECK(EXISTS(
 SELECT 1 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
 JOIN public.course_offerings o ON o.id=student_course_request_items.course_offering_id AND o.school_id=r.school_id
 WHERE r.id=student_course_request_items.request_id AND r.school_id=student_course_request_items.school_id
 AND r.status IN ('draft','submitted') AND private.is_student_self(r.student_id)
 AND w.is_open=true AND (w.closes_at IS NULL OR w.closes_at>=now()) AND o.is_active=true
));

DROP POLICY IF EXISTS student_course_items_student_delete ON public.student_course_request_items;
CREATE POLICY student_course_items_student_delete ON public.student_course_request_items FOR DELETE TO authenticated
USING(EXISTS(SELECT 1 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
 WHERE r.id=student_course_request_items.request_id AND r.status IN ('draft','submitted')
 AND private.is_student_self(r.student_id) AND w.is_open=true
 AND (w.closes_at IS NULL OR w.closes_at>=now())));

CREATE OR REPLACE FUNCTION public.submit_student_course_request(p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_student_id uuid; v_max_electives integer; v_electives integer; v_total integer;
BEGIN
 SELECT r.student_id,w.elective_choices_allowed INTO v_student_id,v_max_electives
 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
 WHERE r.id=p_request_id AND r.status IN ('draft','submitted') AND w.is_open=true
 AND (w.opens_at IS NULL OR w.opens_at<=now()) AND (w.closes_at IS NULL OR w.closes_at>=now());
 IF v_student_id IS NULL OR NOT private.is_student_self(v_student_id) THEN
  RAISE EXCEPTION 'This course selection cannot be submitted by this account or the selection window is closed';
 END IF;
 SELECT count(*),count(*) FILTER(WHERE choice_type='elective') INTO v_total,v_electives
 FROM public.student_course_request_items WHERE request_id=p_request_id;
 IF v_total=0 THEN RAISE EXCEPTION 'Choose at least one course before submitting'; END IF;
 IF v_electives>v_max_electives THEN RAISE EXCEPTION 'Choose no more than % elective courses',v_max_electives; END IF;
 UPDATE public.student_course_requests SET status='submitted',submitted_at=now(),updated_at=now() WHERE id=p_request_id;
 RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.submit_student_course_request(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_student_course_request(uuid) TO authenticated;
