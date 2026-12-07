# PR #17 staging role-test plan

Status: **Prepared, not executed.** This plan uses fictional records only. Run it only against a disposable staging Supabase project after the canonical migrations and PR #17 remediation migration have been applied. Never run destructive setup or authorization tests against production.

Related checklist: `docs/security/AUTHORIZATION_TEST_MATRIX.md`
Structural checks: `supabase/tests/pr17_security_postflight.sql`

## 1. Test environment rules

- Use a separate Supabase project or disposable branch. Do not point test clients at the production project.
- Create a distinct Supabase Auth account for every identity below. Do not change JWT claims or reuse one account to impersonate multiple roles.
- Use synthetic names and generated UUIDs. Do not copy real student, staff, IEP, meeting, or schedule records.
- Record the staging project reference, migration versions, test account IDs, fixture IDs, timestamp, and actual outcome.
- Keep service-role credentials on the trusted setup side only. Never put them in a browser, client bundle, test screenshot, or test account.
- Run the postflight SQL script first. A pass there proves catalog/privilege structure only; it does not prove row-level authorization.

## 2. Synthetic fixture blueprint

Create two fictional districts and three campuses:

| Fixture | Synthetic label | Purpose |
|---|---|---|
| District A | Northstar Public Schools | Primary test district |
| Campus A1 | Northstar High | Case-management and staff tests |
| Campus A2 | Northstar Middle | Same-district campus isolation |
| District B | Cedar Valley Schools | Cross-district isolation |
| Campus B1 | Cedar Valley High | Cross-district records |

Create these fictional students in District A:

| Student | Campus | Case manager | Staff assignment | Portal |
|---|---|---|---|---|
| Student A | A1 | Case Manager A1 | Teacher A, released | Not linked |
| Student B | A1 | Case Manager A1 | Para A, released | Not linked |
| Student C | A1 | Case Manager A2 | None | Not linked |
| Student D | A1 | Case Manager A2 | None | Entitled student account |
| Student E | A1 | Case Manager A2 | None | Student account without entitlement |
| Student F | A2 | Case Manager A2 or A2-scoped manager | None | Not linked |

Create one additional student, Student G, in Campus B1 / District B.

For each student create:
- one active student record with a matching school/campus and case-manager relationship;
- one fictional IEP goal;
- one fictional weekly progress record where useful for read/update/delete checks;
- one meeting for students A, C, and D;
- no real-world identifying information.

Create staff identities and assignments:

| Identity | Membership / role | Assignment |
|---|---|---|
| Platform Admin | Active platform-admin allowlist entry | Platform-wide |
| District Admin A | District A administrator | District A |
| District Admin B | District B administrator | District B |
| School Admin A1 | Campus A1 administrator | Campus A1 only |
| Case Manager A1 | Case manager at A1 | Students A and B |
| Case Manager A2 | Case manager at A1/A2 as configured | Students C, D, E and F only |
| Teacher A | Teacher at A1 | Student A, released |
| Teacher Unreleased | Teacher at A1 | Student C, unreleased |
| Para A | Paraprofessional at A1 | Student B, released |
| Former Staff | Previously assigned at A1 | Assignment revoked before test |
| Student D user | Student identity linked to D | Student portal entitlement enabled |
| Student E user | Student identity linked to E | No student portal entitlement |
| District B staff | Staff/member of District B only | No District A assignment |
| Anonymous | No authenticated session | None |

Use the actual role and membership fields supported by the migrations. If the schema cannot represent a fixture exactly as described, document the difference rather than inventing columns or bypassing the app's authorization model.

## 3. Execution order and expected outcomes

### A. Baseline and anonymous access

1. Run `supabase/tests/pr17_security_postflight.sql` using the staging SQL editor.
   - Expected: all structural assertions pass.
2. With no authenticated session, attempt reads and writes against students, goals, weekly progress, meetings, student course requests, graduation progress, and assignments through the same API surface used by the app.
   - Expected: no protected student records are returned; writes are denied.
3. Confirm the anonymous client cannot call protected admin or progress RPCs.
   - Expected: denied.

### B. Administrator boundaries

1. Platform Admin reads and administers District A and District B.
   - Expected: allowed.
2. District Admin A reads and administers District A records.
   - Expected: allowed.
3. District Admin A attempts to read, update, and delete District B student, meeting, and progress records.
   - Expected: denied or zero rows; no mutation.
4. District Admin B attempts the equivalent operations against District A.
   - Expected: denied or zero rows; no mutation.
5. School Admin A1 attempts to access Campus A2 and Campus B1 records.
   - Expected: denied unless the actual configured role explicitly grants broader scope.
6. Test admin authorization when the allowlist/membership check returns false and, separately, when the authorization RPC errors in a controlled staging-only test.
   - Expected: protected admin route and admin actions fail closed; no stale admin session remains.

### C. Case-manager boundaries and reassignment

1. Case Manager A1 reads Students A and B, their goals, progress, and meetings.
   - Expected: allowed.
2. Case Manager A1 attempts to read or modify Student C, D, E, F, and G records.
   - Expected: denied or zero rows.
3. Case Manager A2 reads only the students assigned to that account.
   - Expected: allowed for assigned records; denied for A and B.
4. Reassign Student A from Case Manager A1 to Case Manager A2.
5. Repeat access checks:
   - Former Case Manager A1: cannot read or manage Student A's current records or meetings.
   - New Case Manager A2: can read and manage Student A's existing meeting history.
6. Attempt to use an old meeting's stored `case_manager_id` or original creator identity to regain access.
   - Expected: denied to former owner; current assignment governs access.

### D. Teacher and paraprofessional progress access

1. Teacher A reads the minimum permitted directory and progress information for Student A.
   - Expected: allowed only for the released assignment and permitted fields.
2. Teacher A attempts to read Student B or C, another campus, and District B.
   - Expected: denied or zero rows.
3. Teacher Unreleased attempts to read and submit progress for Student C.
   - Expected: denied until the assignment is released.
4. Para A reads permitted information and submits progress for Student B.
   - Expected: allowed within the released assignment.
5. Former Staff attempts the same actions after revocation.
   - Expected: denied.
6. Teacher A and Para A submit progress through the approved public RPC.
   - Expected: RPC succeeds only for assigned students; stored student, school, staff, and case-manager identifiers are validated/derived by trusted server logic.
7. Attempt direct table INSERT into `weekly_progress`, including a column-list INSERT.
   - Expected: denied for every authenticated staff role.
8. Attempt direct execution of `private.submit_weekly_progress` and `private.submit_weekly_progress_batch`.
   - Expected: denied.
9. Attempt to update another student's progress or change a row's student, school, or case-manager identifiers.
   - Expected: denied; no partial or cross-student mutation.
10. Verify correction behavior after case-manager reassignment.
   - Expected: only the current case manager or authorized school admin can correct progress, and row/student/school/case-manager integrity remains intact.

### E. Student portal boundaries

1. Student D reads their own permitted course-selection and graduation information.
   - Expected: allowed while the relevant student-portal entitlement is enabled.
2. Student D attempts to read Student E's or any other student's records.
   - Expected: denied or zero rows.
3. Student E attempts self-service reads and writes without the portal entitlement.
   - Expected: denied.
4. Student D creates, updates, and deletes their own draft course-request items while the selection window is open.
   - Expected: allowed only for their own request.
5. Student D changes the student ID, school ID, request owner, or offering to another student's/district's values.
   - Expected: denied; no partial write.
6. Submit the course request, then attempt further student edits.
   - Expected: locked/denied after submission.
7. Disable the student-portal entitlement and repeat the reads/writes.
   - Expected: denied.

### F. Directory and campus isolation

1. A user with only case-management or data-entry module access requests the broad scheduling student directory.
   - Expected: only assigned/authorized students are returned, not the entire campus roster.
2. A user with an explicitly entitled scheduling, student-management, course-planning, graduation, or inclusion module tests the campus directory allowed by that module.
   - Expected: only the scope granted by active membership and module entitlement.
3. District B staff attempts to enumerate District A students.
   - Expected: no District A records.
4. Test Student F at Campus A2 and Student G at District B against every directory path used by the UI.
   - Expected: campus and district boundaries remain enforced.

### G. Identifier-tampering tests

Attempt each invalid combination through the real app/API workflow and any relevant RPC:

- Student A with Campus A2 or Campus B1 `school_id`.
- Student A with Student C's `case_manager_id`.
- Student A with a goal belonging to Student C.
- A District A course request with a District B offering.
- A Campus A1 meeting with a case manager from another campus.
- A progress submission with forged `entered_by_user_id` or `entered_by_id`.
- A student course-request item with another student's request ID or ownership.

Expected for every case: request is denied or rejected, no row is created/changed, and no related row is partially written.

## 4. Evidence log template

Copy one row per attempted operation. Do not mark a test passed based on a migration applying or a policy merely existing.

| Test ID | Staging project | Account role / user ID | Fixture IDs | Operation | Expected | Actual | Pass/Fail | Timestamp / reviewer |
|---|---|---|---|---|---|---|---|---|
| A-01 |  |  |  |  |  |  | Not run |  |

Attach sanitized request/response evidence or SQL output. Never include service-role keys, access tokens, real student data, or secrets.

## 5. Exit criteria

PR #17 is not security-verified until:
- the clean migration rebuild succeeds from an empty staging database;
- the postflight structural SQL passes;
- every applicable positive and negative role test above is executed using separate authenticated identities;
- all identifier-tampering tests are rejected without partial writes;
- failures are fixed and the affected tests are rerun;
- the final evidence log is reviewed.

**Current result: plan prepared only. No staging environment has been created, no role-session test has been executed, and no test is marked passed.**
