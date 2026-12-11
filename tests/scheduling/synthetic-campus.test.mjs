import test from "node:test";
import assert from "node:assert/strict";
import { buildScheduleReview } from "../../lib/scheduling/review.ts";
import { meetingSlotsOverlap } from "../../lib/scheduling/validation.ts";
import { makeSyntheticCampusScenario, syntheticCampuses } from "./fixtures/synthetic-campus-fixtures.mjs";

for (const campus of syntheticCampuses) {
  test(`${campus.code}: synthetic schedule review classifies conflicts, missing courses, capacity, and ready schedules`, () => {
    const scenario = makeSyntheticCampusScenario(campus);
    const review = buildScheduleReview(scenario);

    assert.equal(review.conflicts.length, 1, "one deliberately conflicting student");
    assert.equal(review.conflicts[0].student.id, `${campus.code.toLowerCase()}-conflict`);

    const missing = review.missing.filter(item => item.student.id === `${campus.code.toLowerCase()}-missing`);
    assert.equal(missing.length, 1, "alternate requests must not be treated as required assignments");
    assert.equal(missing[0].reason, "No linked master schedule section");

    const full = review.missing.find(item => item.student.id === `${campus.code.toLowerCase()}-full`);
    assert.equal(full?.reason, "All matching sections are full");

    const capacity = review.capacity.find(item => item.section.id === `${campus.code.toLowerCase()}-sec-capacity`);
    assert.equal(capacity?.enrolled, 9);
    assert.equal(capacity?.percent, 90);
    assert.equal(capacity?.over, false);

    assert.deepEqual(review.ready.map(student => student.id), [`${campus.code.toLowerCase()}-ready`]);
    assert.equal(review.incompleteStudentIds.has(`${campus.code.toLowerCase()}-conflict`), true);
    assert.equal(review.incompleteStudentIds.has(`${campus.code.toLowerCase()}-missing`), true);
  });
}

test("WHS and NGC A/B rotations allow same-number A and B courses without a conflict", () => {
  for (const campus of syntheticCampuses.filter(item => item.rotation === "ab")) {
    const { periods } = makeSyntheticCampusScenario(campus);
    assert.equal(meetingSlotsOverlap(periods.p2a.id, periods.p2a.name, periods.p2b.id, periods.p2b.name), false);
  }
});

test("WHS and NGC daily classes conflict with either A-day or B-day in the same period", () => {
  for (const campus of syntheticCampuses.filter(item => item.rotation === "ab")) {
    const { periods } = makeSyntheticCampusScenario(campus);
    assert.equal(meetingSlotsOverlap(periods.p2daily.id, periods.p2daily.name, periods.p2a.id, periods.p2a.name), true);
    assert.equal(meetingSlotsOverlap(periods.p2daily.id, periods.p2daily.name, periods.p2b.id, periods.p2b.name), true);
  }
});

test("Hall and Tison traditional schedules treat a numbered period as one daily slot", () => {
  for (const campus of syntheticCampuses.filter(item => item.rotation === "daily")) {
    const { periods } = makeSyntheticCampusScenario(campus);
    assert.equal(meetingSlotsOverlap(periods.p2a.id, periods.p2a.name, periods.p2b.id, periods.p2b.name), false);
    assert.equal(meetingSlotsOverlap(periods.p2a.id, periods.p2a.name, periods.p2daily.id, periods.p2daily.name), true);
  }
});

test("synthetic over-capacity enrollment is surfaced instead of being hidden", () => {
  const campus = syntheticCampuses[0];
  const scenario = makeSyntheticCampusScenario(campus);
  scenario.entries.push({
    id: "synthetic-extra-over-capacity",
    student_id: "synthetic-extra-student",
    course_offering_id: "whs-capacity-course",
    master_schedule_entry_id: "whs-sec-capacity",
    class_period_id: "whs-period-b-day-2",
    period_name: "B Day - Period 2",
    course_name: "Synthetic Robotics",
  });
  const review = buildScheduleReview(scenario);
  const row = review.capacity.find(item => item.section.id === "whs-sec-capacity");
  assert.equal(row?.enrolled, 10);
  assert.equal(row?.percent, 100);
  assert.equal(row?.over, false);
  scenario.entries.push({ ...scenario.entries.at(-1), id: "synthetic-overflow-2", student_id: "synthetic-overflow-student" });
  const overflow = buildScheduleReview(scenario).capacity.find(item => item.section.id === "whs-sec-capacity");
  assert.equal(overflow?.enrolled, 11);
  assert.equal(overflow?.over, true);
});
