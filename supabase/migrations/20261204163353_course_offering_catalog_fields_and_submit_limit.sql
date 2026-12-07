ALTER TABLE public.course_offerings
 ADD COLUMN IF NOT EXISTS category text,
 ADD COLUMN IF NOT EXISTS period_rule text,
 ADD COLUMN IF NOT EXISTS schedule_model text,
 ADD COLUMN IF NOT EXISTS campus_label text,
 ADD COLUMN IF NOT EXISTS inclusion_eligible boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS max_sped integer,
 ADD COLUMN IF NOT EXISTS custom_sections text,
 ADD COLUMN IF NOT EXISTS section_label text;

CREATE OR REPLACE FUNCTION public.submit_student_course_request(p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_student_id uuid; v_window_id uuid; v_max_electives integer; v_electives integer;
BEGIN
 SELECT r.student_id,r.window_id,w.elective_choices_allowed INTO v_student_id,v_window_id,v_max_electives
 FROM public.student_course_requests r JOIN public.course_selection_windows w ON w.id=r.window_id
 WHERE r.id=p_request_id AND r.status IN ('draft','submitted') AND w.is_open=true
 AND (w.opens_at IS NULL OR w.opens_at<=now()) AND (w.closes_at IS NULL OR w.closes_at>=now());
 IF v_student_id IS NULL OR NOT private.is_student_self(v_student_id) THEN
  RAISE EXCEPTION 'This course selection cannot be submitted by this account or the selection window is closed';
 END IF;
 SELECT count(*) INTO v_electives FROM public.student_course_request_items i WHERE i.request_id=p_request_id AND i.choice_type='elective';
 IF v_electives > v_max_electives THEN RAISE EXCEPTION 'Choose no more than % elective courses',v_max_electives; END IF;
 UPDATE public.student_course_requests SET status='submitted',submitted_at=now(),updated_at=now() WHERE id=p_request_id;
 RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.submit_student_course_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_student_course_request(uuid) TO authenticated;