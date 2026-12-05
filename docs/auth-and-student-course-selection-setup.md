# ElevatEd authentication and student course selection setup

## Google sign-in provider

ElevatEd has separate staff and student Google sign-in entry points:

- Staff: /login → /auth/staff/callback
- Students: /student/login → /auth/student/callback

Both use the same Supabase Auth Google provider. Enable it once in the Supabase Dashboard:

1. Open Authentication → Sign In / Providers → Google.
2. Enable Google.
3. Create or select an OAuth client in Google Cloud Console.
4. Add the Supabase callback URL shown in the Google provider settings as an authorized redirect URI. It has this form: https://mgafwholnckovzekiufh.supabase.co/auth/v1/callback.
5. Copy the Google OAuth Client ID and Client Secret into the Supabase Google provider settings and save.
6. Under Authentication → URL Configuration, set the production Site URL and add the ElevatEd production URL plus the required Vercel preview URLs to the Redirect URLs allowlist. Include:
   - https://YOUR-PRODUCTION-DOMAIN/auth/staff/callback
   - https://YOUR-PRODUCTION-DOMAIN/auth/student/callback
   - The corresponding Vercel preview callback paths while testing previews.

Do not put the Google Client Secret in a NEXT_PUBLIC_ environment variable or in the GitHub repository.

## Student account matching

**Database prerequisite:** The checked-in migrations and setup SQL currently do not define `claim_student_account()`, the course-selection tables, or their RLS policies. The student portal and course assistant depend on these objects. Do not enable `STUDENT_COURSE_AI_APPROVED` or use student course selection against a database until a reviewed migration implements verified-email matching, one-to-one account linking, and student/counselor row-level policies. The prose below describes the required behavior; it is not evidence that the database currently enforces it.

Student sign-in is not open access to a student roster. Before a student can sign in:

1. An administrator creates/imports the student's record in Student Management.
2. The record must contain the student's exact school Google email address.
3. The student signs in with that Google account.
4. Supabase matches the verified Auth email to exactly one active student record and links the Auth user ID.
5. Row-level security limits the student to their own student record, course history, and course request.

If a student changes email, an administrator must update the email on the student record. A student cannot choose a different student record to link.

## Staff permissions

Staff use /login. Google sign-in succeeds only when the account already has an active ElevatEd membership or is on the platform administrator allowlist. New staff accounts can be created by Google sign-in or the staff registration page; a platform administrator must assign the district, campus, role, and modules before staff access is granted.

The Counselor role receives the course_planning module. Teachers and paraprofessionals do not receive student course-planning access by default.

## Course selection setup

1. Populate campus course offerings in Course Offering for the target school year. Offerings are stored in Supabase and filtered by campus and grade level.
2. Import course history/transcript rows in Student Management → Student profile → Course history. The CSV importer accepts common Skyward transcript columns such as Course Name, Course Code, Subject, School Year, Final Grade, Credits Attempted, Credits Earned, and Completion Status.
3. Make sure each active student record has a student Google email.
4. Assign a Counselor role with the Student Course Planning & Counselor Review module.
5. Open Course Selection Administration, configure the registration window, elective-choice limit, and dates, then open the window.
6. Students sign in at /student/login and make choices at /course-selection.

Draft and returned student requests are editable while the window is open. Submitted requests are locked until a counselor returns them. The default is six elective choices. Submitted requests are reviewed by a counselor and remain separate from official student schedules until staff approve and schedule them.

## Recommendation behavior

The course-selection page's visible suggestions are deterministic, explainable rules. A separate conversational AI assistant is available only when its server approval flag is enabled. Both use recorded course history and the campus course catalog. A low recent math grade in an advanced course prioritizes a matching regular course when the catalog provides a clear regular/advanced pair; the advanced option remains selectable. If the catalog does not make the course sequence clear, the page avoids claiming an unsupported placement and leaves the decision for counselor review.

No sample students, transcript rows, or demo course offerings are inserted into production.
