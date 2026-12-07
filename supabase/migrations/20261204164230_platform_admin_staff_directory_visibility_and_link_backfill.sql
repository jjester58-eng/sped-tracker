
DROP POLICY IF EXISTS case_managers_platform_admin_read ON public.case_managers;
CREATE POLICY case_managers_platform_admin_read ON public.case_managers
 FOR SELECT TO authenticated USING(private.is_platform_admin());
DROP POLICY IF EXISTS teachers_platform_admin_read ON public.teachers;
CREATE POLICY teachers_platform_admin_read ON public.teachers
 FOR SELECT TO authenticated USING(private.is_platform_admin());

UPDATE public.case_managers cm SET user_id=u.id
FROM auth.users u WHERE lower(cm.email)=lower(u.email) AND cm.user_id IS NULL;
UPDATE public.teachers t SET user_id=u.id
FROM auth.users u WHERE lower(t.email)=lower(u.email) AND t.user_id IS NULL;
UPDATE public.data_entry_people d SET user_id=u.id
FROM auth.users u WHERE lower(d.email)=lower(u.email) AND d.user_id IS NULL;
