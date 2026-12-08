-- Link each teaching section to the catalog record for the same campus and school year.
-- Nullable during rollout so existing legacy schedule rows remain readable and can be linked by an administrator.

alter table public.course_offerings
  add constraint course_offerings_id_school_year_scope_key
  unique (id, school_id, school_year);

alter table public.master_schedule_entries
  add column course_offering_id uuid;

alter table public.master_schedule_entries
  add constraint master_schedule_entries_course_offering_scope_fkey
  foreign key (course_offering_id, school_id, school_year)
  references public.course_offerings (id, school_id, school_year)
  on update restrict
  on delete restrict;

create index master_schedule_entries_course_offering_id_idx
  on public.master_schedule_entries (course_offering_id)
  where course_offering_id is not null;
