-- N-4: a data-entry person must belong to the same campus as the records that
-- reference them. case_manager_id received composite campus keys in C-01;
-- data_entry_person_id did not, so an assignment or class at one campus could
-- name a data-entry person from another campus or another district.
--
-- Both references keep their existing delete behavior:
--   data_entry_assignments.data_entry_person_id  ON DELETE CASCADE
--   classes.data_entry_person_id                 ON DELETE SET NULL
-- Validation fails closed if existing rows violate the rule (see
-- docs/security/C01_PRODUCTION_PREFLIGHT.sql).

ALTER TABLE public.data_entry_people
  ADD CONSTRAINT data_entry_people_id_school_id_unique UNIQUE (id, school_id);

ALTER TABLE public.data_entry_assignments
  ADD CONSTRAINT data_entry_assignments_person_school_fkey
  FOREIGN KEY (data_entry_person_id, school_id)
  REFERENCES public.data_entry_people (id, school_id)
  ON DELETE CASCADE
  NOT VALID;

ALTER TABLE public.classes
  ADD CONSTRAINT classes_data_entry_person_school_fkey
  FOREIGN KEY (data_entry_person_id, school_id)
  REFERENCES public.data_entry_people (id, school_id)
  ON DELETE SET NULL (data_entry_person_id)
  NOT VALID;

ALTER TABLE public.data_entry_assignments
  VALIDATE CONSTRAINT data_entry_assignments_person_school_fkey;
ALTER TABLE public.classes
  VALIDATE CONSTRAINT classes_data_entry_person_school_fkey;
