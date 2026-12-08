import test from "node:test";
import assert from "node:assert/strict";
import {
  meetingSlotsOverlap,
  validateMasterSchedulePlacement,
  validateStudentSchedulePlacement,
} from "../../lib/scheduling/validation.ts";

test("A-day and B-day sections in the same numbered period do not overlap", () => {
  assert.equal(meetingSlotsOverlap("a2", "A Day - Period 2", "b2", "B Day - Period 2"), false);
});

test("Daily sections overlap both A-day and B-day", () => {
  assert.equal(meetingSlotsOverlap("d2", "Daily - Period 2", "a2", "A Day - Period 2"), true);
  assert.equal(meetingSlotsOverlap("d2", "Daily - Period 2", "b2", "B Day - Period 2"), true);
});

test("same-rotation sections overlap, but different numbered periods do not", () => {
  assert.equal(meetingSlotsOverlap("a2", "A Day - Period 2", "a2-copy", "A Day - Period 2"), true);
  assert.equal(meetingSlotsOverlap("a2", "A Day - Period 2", "a4", "A Day - Period 4"), false);
});

test("legacy unlabelled period IDs retain daily overlap semantics", () => {
  assert.equal(meetingSlotsOverlap("period-2", "Daily - Period 2", "a2", "A Day - Period 2"), true);
  assert.equal(meetingSlotsOverlap("period-2", "Daily - Period 2", "b2", "B Day - Period 2"), true);
});

test("teacher and room conflicts respect A/B rotation", () => {
  const existing = [{
    id: "existing-a2",
    teacher_id: "teacher-1",
    class_period_id: "a2",
    period_name: "A Day - Period 2",
    room: "101",
  }];
  const bDay = validateMasterSchedulePlacement({
    teacher_id: "teacher-1",
    class_period_id: "b2",
    period_name: "B Day - Period 2",
    room: "101",
  }, existing);
  assert.deepEqual(bDay, []);

  const aDay = validateMasterSchedulePlacement({
    teacher_id: "teacher-1",
    class_period_id: "a2-new",
    period_name: "A Day - Period 2",
    room: "101",
  }, existing);
  assert.deepEqual(aDay.map(issue => issue.code).sort(), ["room_conflict", "teacher_conflict"]);
});

test("Daily teacher assignment conflicts with A-day and B-day assignments", () => {
  const existing = [{
    id: "daily-p1",
    teacher_id: "teacher-1",
    class_period_id: "daily-p1",
    period_name: "Daily - Period 1",
    room: "101",
  }];
  for (const [id, label] of [["a-p1", "A Day - Period 1"], ["b-p1", "B Day - Period 1"]]) {
    const issues = validateMasterSchedulePlacement({
      teacher_id: "teacher-1",
      class_period_id: id,
      period_name: label,
      room: "202",
    }, existing);
    assert.deepEqual(issues.map(issue => issue.code), ["teacher_conflict"]);
  }
});

test("student cannot be assigned two classes in an overlapping rotation", () => {
  const existing = [{
    id: "student-a2",
    student_id: "student-1",
    class_period_id: "a2",
    period_name: "A Day - Period 2",
  }];
  assert.deepEqual(
    validateStudentSchedulePlacement("student-1", {
      id: "section-b2", class_period_id: "b2", period_name: "B Day - Period 2",
    }, existing, 1),
    [],
  );
  assert.equal(
    validateStudentSchedulePlacement("student-1", {
      id: "section-d2", class_period_id: "d2", period_name: "Daily - Period 2",
    }, existing, 1)[0]?.code,
    "student_conflict",
  );
});

test("section capacity is enforced when there is no time conflict", () => {
  const issues = validateStudentSchedulePlacement("student-2", {
    id: "section-a4", class_period_id: "a4", period_name: "A Day - Period 4", capacity: 24,
  }, [], 24);
  assert.deepEqual(issues.map(issue => issue.code), ["section_full"]);
});

test("drag-and-drop move is rejected when the destination teacher or room is occupied", () => {
  const candidate = { id: "moving", teacher_id: "t2", class_period_id: "a2", period_name: "A Day - Period 2", room: "Room 101" };
  const destinationTeacherConflict = validateMasterSchedulePlacement(candidate, [
    { id: "busy-teacher", teacher_id: "t2", class_period_id: "daily2", period_name: "Daily - Period 2", room: "Room 102" },
  ], candidate.id);
  assert.equal(destinationTeacherConflict[0]?.code, "teacher_conflict");

  const destinationRoomConflict = validateMasterSchedulePlacement(candidate, [
    { id: "busy-room", teacher_id: "t3", class_period_id: "a2", period_name: "A Day - Period 2", room: "room 101" },
  ], candidate.id);
  assert.equal(destinationRoomConflict[0]?.code, "room_conflict");
});
