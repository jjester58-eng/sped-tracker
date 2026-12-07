ALTER TABLE public.user_memberships DROP CONSTRAINT IF EXISTS user_memberships_role_check;
ALTER TABLE public.user_memberships ADD CONSTRAINT user_memberships_role_check CHECK(role=ANY(ARRAY[
'district_admin'::text,'school_admin'::text,'case_manager'::text,'counselor'::text,'teacher'::text,'paraprofessional'::text,'data_entry'::text,'scheduler'::text,'inclusion_support'::text,'viewer'::text
]));