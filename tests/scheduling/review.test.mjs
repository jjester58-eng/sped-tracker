import test from "node:test";
import assert from "node:assert/strict";
import { buildScheduleReview } from "../../lib/scheduling/review.ts";

const students = [{ id: "s1", name: "Avery" }, { id: "s2", name: "Blake" }];
const sections = [
  { id: "sec1", course_offering_id: "math", class_period_id: "p1", period_name: "Daily - Period 1", capacity: 10 },
  { id: "sec2", course_offering_id: "ela", class_period_id: "p2", period_name: "Daily - Period 2", capacity: 10 },
];
const requests = [{ id: "r1", student_id: "s1" }, { id: "r2", student_id: "s2" }];
const requestItems = [
  { id: "i1", request_id: "r1", course_offering_id: "math", choice_type: "required" },
  { id: "i2", request_id: "r1", course_offering_id: "ela", choice_type: "elective" },
  { id: "i3", request_id: "r2", course_offering_id: "ela", choice_type: "required" },
];
const courses = [{ id: "math", course_name: "Math" }, { id: "ela", course_name: "ELA" }];

test("review identifies incomplete requests, period conflicts, capacity warnings, and ready students", () => {
  const result = buildScheduleReview({
    students, sections, requests, requestItems, courses,
    entries: [
      { id: "e1", student_id: "s1", course_offering_id: "math", master_schedule_entry_id: "sec1", class_period_id: "p1", period_name: "Daily - Period 1", course_name: "Math" },
      { id: "e2", student_id: "s1", course_offering_id: "ela", master_schedule_entry_id: "sec2", class_period_id: "p2", period_name: "Daily - Period 2", course_name: "ELA" },
      { id: "e3", student_id: "s2", course_offering_id: "math", master_schedule_entry_id: "sec1", class_period_id: "p1", period_name: "Daily - Period 1", course_name: "Math" },
    ],
  });
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.missing.length, 1);
  assert.equal(result.missing[0].reason, "Not assigned yet");
  assert.deepEqual(result.ready.map(student => student.id), ["s1"]);
  assert.equal(result.capacity.length, 1);
  assert.equal(result.capacity[0].percent, 100);
});

test("review detects same-student overlapping periods and no-section requests", () => {
  const result = buildScheduleReview({
    students: [students[0]], sections: [sections[0]], requests: [requests[0]],
    requestItems: [requestItems[1]], courses, entries: [
      { id: "e1", student_id: "s1", course_offering_id: "math", master_schedule_entry_id: "sec1", class_period_id: "p1", period_name: "Daily - Period 1", course_name: "Math" },
      { id: "e2", student_id: "s1", course_offering_id: null, master_schedule_entry_id: null, class_period_id: "p1-copy", period_name: "Daily - Period 1", course_name: "Study Hall" },
    ],
  });
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.missing[0].reason, "No linked master schedule section");
  assert.equal(result.ready.length, 0);
});
