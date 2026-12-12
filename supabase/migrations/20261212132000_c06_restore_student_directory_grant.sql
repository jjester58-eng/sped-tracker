-- C-06: 20261207090000 revoked EXECUTE on every function in schema private and
-- re-granted a list that omitted get_scheduling_student_directory(). The
-- security_invoker view public.scheduling_student_directory calls that
-- function, so the view failed for every user and the teacher data-entry page
-- and student pickers showed nothing.
--
-- The function filters rows itself (platform admin, campus access by module,
-- case manager, released data-entry assignment, or the student). Grant only
-- this one function; do not re-grant the whole schema.

GRANT EXECUTE ON FUNCTION private.get_scheduling_student_directory() TO authenticated;
