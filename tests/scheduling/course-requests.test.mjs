import test from "node:test";
import assert from "node:assert/strict";
import { aggregateStudentCourseDemand, isCourseGradeEligible } from "../../lib/scheduling/course-requests.ts";

const catalog = [
  { id: "math", course_name: "Algebra I", course_code: "A1", department: "Math", period_rule: "A/B Block", schedule_model: "A/B Block", prerequisites: "Pre-Algebra" },
  { id: "art", course_name: "Art I", course_code: "ART1", department: "Fine Arts" },
];

test("aggregate demand counts unique submitted students and excludes drafts and returned requests", () => {
  const rows = aggregateStudentCourseDemand(
    [{ id: "r1", status: "submitted" }, { id: "r2", status: "approved" }, { id: "r3", status: "draft" }, { id: "r4", status: "returned" }],
    [
      { request_id: "r1", course_offering_id: "math", choice_type: "required" },
      { request_id: "r1", course_offering_id: "math", choice_type: "elective" },
      { request_id: "r2", course_offering_id: "math", choice_type: "elective" },
      { request_id: "r3", course_offering_id: "art", choice_type: "elective" },
      { request_id: "r4", course_offering_id: "art", choice_type: "required" },
    ],
    catalog,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].courseOfferingId, "math");
  assert.equal(rows[0].studentRequests, "2");
  assert.match(rows[0].campusNotes, /A\/B Block/);
});

test("alternate choices are reported separately and do not inflate primary demand", () => {
  const rows = aggregateStudentCourseDemand(
    [{ id: "r1", status: "submitted" }, { id: "r2", status: "under_review" }],
    [
      { request_id: "r1", course_offering_id: "math", choice_type: "alternate" },
      { request_id: "r2", course_offering_id: "math", choice_type: "elective" },
    ],
    catalog,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].studentRequests, "1");
  assert.match(rows[0].campusNotes, /Alternate requests: 1/);
});

test("grade eligibility supports exact grades, ranges, and unrestricted catalogs", () => {
  assert.equal(isCourseGradeEligible(["9", "10"], "10"), true);
  assert.equal(isCourseGradeEligible(["9-12"], "11th Grade"), true);
  assert.equal(isCourseGradeEligible(["9-10"], "11"), false);
  assert.equal(isCourseGradeEligible([], "11"), true);
  assert.equal(isCourseGradeEligible(["9"], null), true);
});
