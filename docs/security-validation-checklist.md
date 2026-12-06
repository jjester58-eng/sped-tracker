# ElevatEd Security Validation Checklist

Do not load real student records until every required test below passes.

## Test setup

Use a dedicated staging Supabase project and fictional records only. Do not use real student names, IDs, email addresses, IEPs, or progress notes.

Create separate authenticated test accounts for:
- District administrator
- Campus administrator
- Case Manager A
- Case Manager B
- Teacher with an active but unreleased assignment
- Teacher with an active released assignment
- Teacher with no assignment
- Scheduling-only staff member
- Student portal user
- Administrator in a second district

Create fictional students:
- Student A: District 1 / Campus 1 / Case Manager A
- Student B: District 1 / Campus 1 / Case Manager B
- Student C: District 2 / Campus 2 / Case Manager C

Create data-entry assignments for the assigned teacher, initially with `is_released = false`.

## Required authorization tests

### Student directory
- [ ] Scheduling-only staff can read only the limited `scheduling_student_directory` fields: ID, school ID, name, grade, and active status.
- [ ] Scheduling-only staff cannot read the base `students` table.
- [ ] Scheduling-only staff cannot read IEP goals, weekly progress, enrollment history, or student status history.
- [ ] A user from District 1 cannot read District 2 students through the view or base tables.

### IEP goals
- [ ] Case Manager A can read and update Student A's goals.
- [ ] Case Manager A cannot read or update Student B's goals.
- [ ] Assigned teachers and paraprofessionals cannot read IEP goals, even after data-entry release.
- [ ] Student portal user can read only their own permitted goals.
- [ ] School administrators can administer goals only within their district/campus scope.

### Data-entry release
- [ ] Assigned teacher cannot read progress notes or submit progress while assignment is unreleased.
- [ ] Case Manager A can release only assignments connected to Case Manager A's actual caseload.
- [ ] Case Manager A cannot release an assignment belonging to Case Manager B.
- [ ] After release, assigned teacher can read progress only for the released student/caseload.
- [ ] After release, assigned teacher can submit progress for the released student.
- [ ] Assigned teacher cannot submit progress for an unassigned student or another district.
- [ ] Revoking release immediately blocks further progress reads and submissions.
- [ ] Inactive assignments and inactive staff profiles cannot authorize access.

### Progress submission integrity
- [ ] Browser-supplied school ID, case-manager ID, or entered-by user ID cannot be spoofed because the database derives them.
- [ ] Batch submission is atomic: if one student in a batch is unauthorized, no entries in that batch are committed.
- [ ] Progress submission rejects inactive students, missing case managers, empty notes, and goals belonging to another student.
- [ ] Teacher can update only their own entries while still authorized; case managers/admins retain their authorized review controls.

### Meetings
- [ ] Meeting owner can read and update their own meetings.
- [ ] Case Manager A can read meetings for their assigned students, not Case Manager B's students.
- [ ] A meeting cannot be created or updated with a student from another campus/school.
- [ ] A non-admin cannot attach another case manager's ID to a student meeting.
- [ ] District/campus administrators can manage meetings only within their authorized scope.

### Student lifecycle and district isolation
- [ ] Only district/campus administrators can create, update, or delete student roster records.
- [ ] Case managers can read only their assigned students' enrollment and status history.
- [ ] Students can read only their own permitted portal records.
- [ ] District 1 users cannot read, update, or delete District 2 records across any module.

## Release gate

Do not approve production student data until:
1. Every test above passes using separate authenticated sessions.
2. The Vercel preview passes UI checks for Student Data Entry and Case Manager release/revoke.
3. Supabase security advisors show no unresolved security errors.
4. Auth MFA, rate limits, and CAPTCHA/registration controls have been reviewed.
5. The exact migrations in this repository have been reconciled with the live Supabase migration history.
