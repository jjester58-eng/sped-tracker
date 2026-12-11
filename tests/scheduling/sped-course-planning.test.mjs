import test from "node:test";
import assert from "node:assert/strict";
import { buildSpedCoursePlanningOverlay } from "../../lib/scheduling/sped-course-planning.ts";

test("maps explicit IEP supports to the student's requested course", () => {
  const result = buildSpedCoursePlanningOverlay({
    selections: [
      { student_id: "s1", course_offering_id: "ela", choice_type: "required" },
      { student_id: "s1", course_offering_id: "math", choice_type: "elective" },
    ],
    needs: [
      { id: "a1", student_id: "s1", kind: "accommodation", label: "Text-to-speech", course_offering_id: "ela" },
      { id: "i1", student_id: "s1", kind: "inclusion", label: "In-class support", course_offering_id: "ela" },
    ],
  });

  assert.equal(result.studentCourseOverlays.length, 2);
  assert.deepEqual(result.studentCourseOverlays[0], {
    student_id: "s1",
    course_offering_id: "ela",
    accommodations: ["Text-to-speech"],
    inclusionSupports: ["In-class support"],
    services: [],
  });
  assert.equal(result.courseDemand.find(row => row.course_offering_id === "ela")?.studentsNeedingInclusion, 1);
  assert.equal(result.courseDemand.find(row => row.course_offering_id === "math")?.studentsNeedingInclusion, 0);
});

test("applies explicitly universal supports to all primary requested courses", () => {
  const result = buildSpedCoursePlanningOverlay({
    selections: [
      { student_id: "s1", course_offering_id: "ela", choice_type: "required" },
      { student_id: "s1", course_offering_id: "math", choice_type: "elective" },
      { student_id: "s1", course_offering_id: "art", choice_type: "alternate" },
    ],
    needs: [
      { id: "a1", student_id: "s1", kind: "accommodation", label: "Chunked directions", applies_to_all_courses: true },
    ],
  });

  assert.equal(result.studentCourseOverlays.length, 2);
  assert.equal(result.courseDemand.length, 2);
  assert.equal(result.studentCourseOverlays.every(row => row.accommodations.includes("Chunked directions")), true);
});

test("does not duplicate universal service minutes across multiple courses", () => {
  const result = buildSpedCoursePlanningOverlay({
    selections: [
      { student_id: "s1", course_offering_id: "ela", choice_type: "required" },
      { student_id: "s1", course_offering_id: "math", choice_type: "required" },
    ],
    needs: [
      { id: "svc1", student_id: "s1", kind: "service", label: "Speech therapy", applies_to_all_courses: true, weekly_minutes: 30 },
      { id: "svc2", student_id: "s1", kind: "service", label: "Reading support", course_offering_id: "ela", weekly_minutes: 45 },
    ],
  });

  assert.equal(result.courseDemand.find(row => row.course_offering_id === "ela")?.explicitlyAssignedServiceMinutes, 45);
  assert.equal(result.courseDemand.find(row => row.course_offering_id === "math")?.explicitlyAssignedServiceMinutes, 0);
  assert.equal(result.needsWithoutCourseMapping.length, 0);
});

test("reports unmapped needs and excludes alternate course choices", () => {
  const result = buildSpedCoursePlanningOverlay({
    selections: [
      { student_id: "s1", course_offering_id: "art", choice_type: "alternate" },
    ],
    needs: [
      { id: "a1", student_id: "s1", kind: "accommodation", label: "Preferential seating" },
    ],
  });

  assert.equal(result.studentCourseOverlays.length, 0);
  assert.deepEqual(result.needsWithoutCourseMapping.map(need => need.id), ["a1"]);
});
