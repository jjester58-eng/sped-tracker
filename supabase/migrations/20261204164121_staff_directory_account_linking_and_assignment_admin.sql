
CREATE OR REPLACE FUNCTION private.link_case_manager_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_user_id uuid;
BEGIN
 SELECT u.id INTO v_user_id FROM auth.users u WHERE lower(u.email)=lower(NEW.email) ORDER BY u.created_at LIMIT 1;
 IF v_user_id IS NOT NULL THEN
  UPDATE public.case_managers SET user_id=v_user_id WHERE id=NEW.id AND (user_id IS NULL OR user_id=v_user_id);
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.link_teacher_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_user_id uuid;
BEGIN
 SELECT u.id INTO v_user_id FROM auth.users u WHERE lower(u.email)=lower(NEW.email) ORDER BY u.created_at LIMIT 1;
 IF v_user_id IS NOT NULL THEN
  UPDATE public.teachers SET user_id=v_user_id WHERE id=NEW.id AND (user_id IS NULL OR user_id=v_user_id);
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.link_data_entry_person_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_user_id uuid;
BEGIN
 SELECT u.id INTO v_user_id FROM auth.users u WHERE lower(u.email)=lower(NEW.email) ORDER BY u.created_at LIMIT 1;
 IF v_user_id IS NOT NULL THEN
  UPDATE public.data_entry_people SET user_id=v_user_id WHERE id=NEW.id AND (user_id IS NULL OR user_id=v_user_id);
 END IF;
 RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.link_case_manager_auth_user() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.link_teacher_auth_user() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.link_data_entry_person_auth_user() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS case_manager_auth_user_link ON public.case_managers;
CREATE TRIGGER case_manager_auth_user_link AFTER INSERT OR UPDATE OF email ON public.case_managers
FOR EACH ROW EXECUTE FUNCTION private.link_case_manager_auth_user();
DROP TRIGGER IF EXISTS teacher_auth_user_link ON public.teachers;
CREATE TRIGGER teacher_auth_user_link AFTER INSERT OR UPDATE OF email ON public.teachers
FOR EACH ROW EXECUTE FUNCTION private.link_teacher_auth_user();
DROP TRIGGER IF EXISTS data_entry_person_auth_user_link ON public.data_entry_people;
CREATE TRIGGER data_entry_person_auth_user_link AFTER INSERT OR UPDATE OF email ON public.data_entry_people
FOR EACH ROW EXECUTE FUNCTION private.link_data_entry_person_auth_user();

CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
 INSERT INTO public.user_profiles(user_id,email,display_name)
 VALUES(NEW.id,lower(NEW.email),coalesce(nullif(NEW.raw_user_meta_data->>'full_name',''),nullif(NEW.raw_user_meta_data->>'name','')))
 ON CONFLICT(user_id) DO UPDATE SET email=EXCLUDED.email,display_name=coalesce(public.user_profiles.display_name,EXCLUDED.display_name);

 UPDATE public.case_managers SET user_id=NEW.id WHERE lower(email)=lower(NEW.email) AND (user_id IS NULL OR user_id=NEW.id);
 UPDATE public.teachers SET user_id=NEW.id WHERE lower(email)=lower(NEW.email) AND (user_id IS NULL OR user_id=NEW.id);
 UPDATE public.data_entry_people SET user_id=NEW.id WHERE lower(email)=lower(NEW.email) AND (user_id IS NULL OR user_id=NEW.id);
 RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.handle_new_auth_user() FROM PUBLIC,anon,authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS data_entry_people_school_user_unique
 ON public.data_entry_people(school_id,user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS course_offerings_school_year_active_idx
 ON public.course_offerings(school_id,school_year,is_active);
CREATE INDEX IF NOT EXISTS course_selection_windows_school_year_idx
 ON public.course_selection_windows(school_id,school_year,is_open);
CREATE INDEX IF NOT EXISTS student_course_requests_student_window_idx
 ON public.student_course_requests(student_id,window_id);
CREATE INDEX IF NOT EXISTS student_course_requests_school_status_idx
 ON public.student_course_requests(school_id,status);
CREATE INDEX IF NOT EXISTS student_course_request_items_request_idx
 ON public.student_course_request_items(request_id);
CREATE INDEX IF NOT EXISTS student_course_request_items_offering_idx
 ON public.student_course_request_items(course_offering_id);

DROP POLICY IF EXISTS data_entry_people_platform_admin_write ON public.data_entry_people;
CREATE POLICY data_entry_people_platform_admin_write ON public.data_entry_people
 FOR ALL TO authenticated USING(private.is_platform_admin()) WITH CHECK(private.is_platform_admin());
DROP POLICY IF EXISTS data_entry_assignments_platform_admin_write ON public.data_entry_assignments;
CREATE POLICY data_entry_assignments_platform_admin_write ON public.data_entry_assignments
 FOR ALL TO authenticated USING(private.is_platform_admin()) WITH CHECK(private.is_platform_admin());
