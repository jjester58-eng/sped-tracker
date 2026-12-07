
-- A composite unique key allows child records to enforce campus ownership,
-- not merely that a referenced student exists somewhere in the district.
create unique index if not exists students_id_school_id_uidx
  on public.students (id, school_id);

-- Prevent a valid student ID from being paired with another campus's school_id.
alter table public.data_entry_assignments
  add constraint data_entry_assignments_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.goals
  add constraint goals_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.grade_promotion_reviews
  add constraint grade_promotion_reviews_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.meetings
  add constraint meetings_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.student_course_history
  add constraint student_course_history_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.student_course_requests
  add constraint student_course_requests_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.student_enrollments
  add constraint student_enrollments_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.student_graduation_progress
  add constraint student_graduation_progress_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.student_schedule_entries
  add constraint student_schedule_entries_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.student_status_history
  add constraint student_status_history_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;
alter table public.weekly_progress
  add constraint weekly_progress_student_school_fkey
  foreign key (student_id, school_id) references public.students(id, school_id) not valid;

-- Validate against existing rows; this fails safely if any historical cross-campus links exist.
alter table public.data_entry_assignments validate constraint data_entry_assignments_student_school_fkey;
alter table public.goals validate constraint goals_student_school_fkey;
alter table public.grade_promotion_reviews validate constraint grade_promotion_reviews_student_school_fkey;
alter table public.meetings validate constraint meetings_student_school_fkey;
alter table public.student_course_history validate constraint student_course_history_student_school_fkey;
alter table public.student_course_requests validate constraint student_course_requests_student_school_fkey;
alter table public.student_enrollments validate constraint student_enrollments_student_school_fkey;
alter table public.student_graduation_progress validate constraint student_graduation_progress_student_school_fkey;
alter table public.student_schedule_entries validate constraint student_schedule_entries_student_school_fkey;
alter table public.student_status_history validate constraint student_status_history_student_school_fkey;
alter table public.weekly_progress validate constraint weekly_progress_student_school_fkey;
