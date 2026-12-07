# ElevatEd authorization test matrix

These tests are required before a pilot. They must run against a clean staging Supabase project with synthetic users and synthetic student records. Do not use actual student data.

## Test identities

Create separate authenticated accounts for each row. Do not simulate all roles using a single JWT.

| Identity | Scope / condition |
|---|---|
| Anonymous | No authenticated session |
| Platform administrator | Active platform-admin allowlist entry |
| District administrator A | Active membership in district A |
| District administrator B | Active membership in district B |
| School administrator A1 | Active membership in campus A1 |
| Case manager A1 | Assigned to synthetic students A and B |
| Case manager A2 | Assigned only to synthetic student C |
| Teacher with released assignment | Active staff profile and active, released assignment to student A |
| Teacher with unreleased assignment | Active staff profile but assignment not released |
| Paraprofessional with released assignment | Active staff profile and released assignment to student B |
| Formerly assigned staff | Assignment revoked or case manager changed |
| Student with portal entitlement | Authenticated identity linked to synthetic student D |
| Student without portal entitlement | Authenticated identity linked to synthetic student E |
| Cross-district staff | Membership only in district B attempting district A records |

## Required positive tests

- Platform administrator can administer both synthetic districts.
- District administrator A can administer district A but cannot read or modify district B.
- School administrator A1 is limited to campus A1 unless the role is explicitly district-wide.
- Case manager A1 can read assigned students A and B, their goals, progress, and meetings.
- Case manager A2 can read student C but not students A or B.
- Released teacher/paraprofessional can read only the minimal directory information and progress information allowed for their released student assignments.
- Released staff can submit progress through `public.submit_weekly_progress_batch`.
- A student with portal entitlement can read their own permitted graduation and course-selection records.
- A student with portal entitlement can create/update/delete only their own draft course-request items while the selection window is open; submission locks further student edits.
- A student can never read or modify another student's records, even within the same district.

## Required negative tests

For every sensitive table and RPC, assert denial or zero rows for unauthorized operations:

- Anonymous reads and writes to all student, IEP, progress, meeting, enrollment, lifecycle, and assignment tables.
- Administrator login and protected-page access when `public.is_admin()` returns false or errors; both must fail closed and the session must not retain administrator access.
- Teacher with no assignment attempts to read or submit progress for any student.
- Teacher with unreleased assignment attempts to read or submit progress.
- Released teacher attempts to read another student in the same campus or another district.
- Revoked staff attempts access after assignment revocation.
- Former case manager attempts access after the student is reassigned.
- Case manager attempts to access another case manager's student.
- District A administrator attempts to read, update, or delete district B records.
- Student without student-portal entitlement attempts self-service reads and writes.
- Student attempts to change the student ID, school ID, or request ownership on course-selection rows.
- Staff attempts to update another student's progress or reassign a progress row to another student.
- Any authenticated user attempts direct INSERT into `weekly_progress`, including explicit column-list inserts against every formerly granted column; table-level and column-level INSERT must both be denied. Only the validated public RPC should create a record.
- Any client attempts direct execution of internal implementation functions in the `private` schema, including `private.submit_weekly_progress` and `private.submit_weekly_progress_batch`; those must be denied. Only explicitly granted RLS helpers and public RPC wrappers should be executable.
- A former meeting owner/creator whose case-manager assignment is removed attempts to read, update, and delete the meeting; all must be denied.
- After a student is reassigned, the new case manager can read and manage the student's existing meeting history, while the former case manager cannot.
- A case manager attempts to read or modify a meeting whose `student_id` belongs to another campus or whose `school_id` does not match the student; the operation must be denied.

## Mutation / tampering tests

For each insert/update RPC and table policy, submit deliberately mismatched identifiers:

- Student A with campus B's `school_id`.
- Student A with student C's `case_manager_id`.
- Student A with a goal belonging to student C.
- Course request A with an offering from district B.
- Meeting A with a case manager from another campus.
- Progress record A with a forged `entered_by_user_id` or `entered_by_id`.

All must fail without partially writing records.

## Execution evidence

For each test record:
- exact staging database/project identifier (never a production identifier),
- test account role and synthetic IDs,
- SQL/API operation and expected result,
- actual result,
- pass/fail,
- timestamp and reviewer.

A migration being applied successfully is not an authorization test. Do not mark a test passed unless the operation was actually attempted under the intended authenticated role.
