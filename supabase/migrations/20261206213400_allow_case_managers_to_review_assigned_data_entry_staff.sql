
DROP POLICY IF EXISTS data_entry_people_case_manager_read ON public.data_entry_people;
CREATE POLICY data_entry_people_case_manager_read
ON public.data_entry_people
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.data_entry_assignments a
    WHERE a.data_entry_person_id = data_entry_people.id
      AND private.can_manage_data_entry_assignment(a.id)
  )
);
