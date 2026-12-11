import test from "node:test";
import assert from "node:assert/strict";
import { buildScheduleScenario } from "../../lib/scheduling/scenario.ts";

const demand = (overrides = {}) => ({
  id: "course-1", section: "Math", item: "Algebra I", aDay: "P2", bDay: "P2",
  startTime: "", endTime: "", studentRequests: "50", targetSize: "25",
  maxSections: "6", campusNotes: "", ...overrides,
});

const periods = [
  { id: "daily-1", name: "Daily - Period 1", sort_order: 101 },
  { id: "a-2", name: "A Day - Period 2", sort_order: 202 },
  { id: "b-2", name: "B Day - Period 2", sort_order: 203 },
];
const teachers = [{ id: "t1", name: "Teacher One" }, { id: "t2", name: "Teacher Two" }];

test("scenario proposes the requested A/B periods and never assigns a named teacher", () => {
  const result = buildScheduleScenario({
    demandRows: [demand()],
    periods,
    teachers,
    existingEntries: [],
  });
  assert.equal(result.placements.length, 2);
  assert.ok(result.placements.every(item => item.periodName === "A Day - Period 2" || item.periodName === "B Day - Period 2"));
  assert.ok(result.placements.every(item => !("teacherId" in item) && !("teacherName" in item)));
});

test("daily existing assignments reduce teacher capacity on both A and B rotations", () => {
  const result = buildScheduleScenario({
    demandRows: [demand({ aDay: "P2", bDay: "" , studentRequests: "25" })],
    periods,
    teachers,
    existingEntries: [{ id: "busy", teacher_id: "t1", class_period_id: "daily-1", period_name: "Daily - Period 2" }],
  });
  assert.equal(result.placements.length, 1);
  assert.equal(result.placements[0].periodName, "A Day - Period 2");
  assert.equal(result.placements[0].availableStaffBeforePlacement, 1);
});

test("planner flags staffing gaps when all teachers are occupied", () => {
  const result = buildScheduleScenario({
    demandRows: [demand({ studentRequests: "25", aDay: "P2", bDay: "" })],
    periods,
    teachers,
    existingEntries: [
      { id: "busy1", teacher_id: "t1", class_period_id: "a-2", period_name: "A Day - Period 2" },
      { id: "busy2", teacher_id: "t2", class_period_id: "a-2", period_name: "A Day - Period 2" },
    ],
  });
  assert.equal(result.placements[0].status, "staffing_gap");
});

test("planner flags invalid demand and missing periods without writing records", () => {
  const invalid = buildScheduleScenario({
    demandRows: [demand({ targetSize: "0" })], periods, teachers, existingEntries: [],
  });
  assert.equal(invalid.invalidRows, 1);
  const empty = buildScheduleScenario({
    demandRows: [demand()], periods: [], teachers, existingEntries: [],
  });
  assert.equal(empty.placements[0].status, "no_periods");
});

test("planner respects the row's per-teacher section-load ceiling", () => {
  const loadEntries = [
    { id: "e1", teacher_id: "t1", class_period_id: "p1", period_name: "Daily - Period 1", entry_type: "teaching" },
    { id: "e2", teacher_id: "t1", class_period_id: "p3", period_name: "Daily - Period 3", entry_type: "teaching" },
    { id: "e3", teacher_id: "t1", class_period_id: "p4", period_name: "Daily - Period 4", entry_type: "teaching" },
    { id: "e4", teacher_id: "t1", class_period_id: "p5", period_name: "Daily - Period 5", entry_type: "teaching" },
    { id: "e5", teacher_id: "t1", class_period_id: "p6", period_name: "Daily - Period 6", entry_type: "teaching" },
    { id: "e6", teacher_id: "t1", class_period_id: "p7", period_name: "Daily - Period 7", entry_type: "teaching" },
  ];
  const result = buildScheduleScenario({
    demandRows: [demand({ aDay: "P2", bDay: "", studentRequests: "25", maxSections: "6" })],
    periods: [{ id: "a-2", name: "A Day - Period 2", sort_order: 2 }],
    teachers: [teachers[0]],
    existingEntries: loadEntries,
  });
  assert.equal(result.placements[0].status, "staffing_gap");
});

test("daily campuses can use unlabelled or Daily periods when no A/B preference is entered", () => {
  const result = buildScheduleScenario({
    demandRows: [demand({ aDay: "", bDay: "", studentRequests: "25" })],
    periods: [{ id: "p1", name: "Period 1", sort_order: 1 }, { id: "p2", name: "Period 2", sort_order: 2 }],
    teachers,
    existingEntries: [],
  });
  assert.equal(result.placements.length, 1);
  assert.ok(result.placements[0].periodName === "Period 1" || result.placements[0].periodName === "Period 2");
});
