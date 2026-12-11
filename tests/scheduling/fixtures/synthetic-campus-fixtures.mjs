/**
 * Entirely fictional campus data for deterministic scheduling tests.
 * These IDs/names are not derived from district or student records.
 */
export const syntheticCampuses = [
  { code: "WHS", name: "Synthetic High School", rotation: "ab" },
  { code: "NGC", name: "Synthetic North Campus", rotation: "ab" },
  { code: "HALL", name: "Synthetic Hall Middle", rotation: "daily" },
  { code: "TISON", name: "Synthetic Tison Middle", rotation: "daily" },
];

export function makeSyntheticCampusScenario(campus) {
  const id = campus.code.toLowerCase();
  const period = (number, pattern = "Daily") => ({
    id: `${id}-period-${pattern.toLowerCase()}-${number}`,
    name: campus.rotation === "ab" ? `${pattern} - Period ${number}` : `Period ${number}`,
  });
  const p1 = period(1);
  const p2a = campus.rotation === "ab" ? period(2, "A Day") : period(2);
  const p2b = campus.rotation === "ab" ? period(2, "B Day") : period(3);
  const p2daily = period(2, "Daily");
  const students = [
    { id: `${id}-ready`, name: "Synthetic Student Ready", grade_level: "10" },
    { id: `${id}-conflict`, name: "Synthetic Student Conflict", grade_level: "10" },
    { id: `${id}-missing`, name: "Synthetic Student Missing", grade_level: "10" },
    { id: `${id}-full`, name: "Synthetic Student Full", grade_level: "10" },
  ];
  const sections = [
    { id: `${id}-sec-math`, course_offering_id: `${id}-math`, class_period_id: p1.id, period_name: p1.name, capacity: 30 },
    { id: `${id}-sec-english`, course_offering_id: `${id}-english`, class_period_id: p2a.id, period_name: p2a.name, capacity: 30 },
    { id: `${id}-sec-conflict`, course_offering_id: `${id}-conflict-course`, class_period_id: p2daily.id, period_name: p2daily.name, capacity: 24 },
    { id: `${id}-sec-full`, course_offering_id: `${id}-full-course`, class_period_id: p2b.id, period_name: p2b.name, capacity: 1 },
    { id: `${id}-sec-capacity`, course_offering_id: `${id}-capacity-course`, class_period_id: p2b.id, period_name: p2b.name, capacity: 10 },
  ];
  const requests = students.map((student, index) => ({ id: `${id}-request-${index}`, student_id: student.id }));
  const requestItems = [
    { id: `${id}-item-ready-math`, request_id: requests[0].id, course_offering_id: `${id}-math`, choice_type: "required" },
    { id: `${id}-item-ready-english`, request_id: requests[0].id, course_offering_id: `${id}-english`, choice_type: "elective" },
    { id: `${id}-item-conflict`, request_id: requests[1].id, course_offering_id: `${id}-conflict-course`, choice_type: "required" },
    { id: `${id}-item-missing`, request_id: requests[2].id, course_offering_id: `${id}-unoffered`, choice_type: "required" },
    { id: `${id}-item-full`, request_id: requests[3].id, course_offering_id: `${id}-full-course`, choice_type: "required" },
    { id: `${id}-item-alternate`, request_id: requests[2].id, course_offering_id: `${id}-alternate`, choice_type: "alternate" },
  ];
  const entries = [
    { id: `${id}-entry-ready-math`, student_id: students[0].id, course_offering_id: `${id}-math`, master_schedule_entry_id: sections[0].id, class_period_id: p1.id, period_name: p1.name, course_name: "Synthetic Algebra" },
    { id: `${id}-entry-ready-english`, student_id: students[0].id, course_offering_id: `${id}-english`, master_schedule_entry_id: sections[1].id, class_period_id: p2a.id, period_name: p2a.name, course_name: "Synthetic English" },
    { id: `${id}-entry-conflict-1`, student_id: students[1].id, course_offering_id: `${id}-conflict-course`, master_schedule_entry_id: sections[2].id, class_period_id: p2daily.id, period_name: p2daily.name, course_name: "Synthetic Biology" },
    { id: `${id}-entry-conflict-2`, student_id: students[1].id, course_offering_id: `${id}-other-course`, master_schedule_entry_id: null, class_period_id: p2a.id, period_name: p2a.name, course_name: "Synthetic Chemistry" },
    { id: `${id}-entry-full-occupant`, student_id: `${id}-synthetic-full-occupant`, course_offering_id: `${id}-full-course`, master_schedule_entry_id: sections[3].id, class_period_id: p2b.id, period_name: p2b.name, course_name: "Synthetic Art" },
    ...Array.from({ length: 9 }, (_, index) => ({
      id: `${id}-capacity-entry-${index}`,
      student_id: `${id}-capacity-student-${index}`,
      course_offering_id: `${id}-capacity-course`,
      master_schedule_entry_id: sections[4].id,
      class_period_id: p2b.id,
      period_name: p2b.name,
      course_name: "Synthetic Robotics",
    })),
  ];
  const courses = [
    { id: `${id}-math`, course_name: "Synthetic Algebra" },
    { id: `${id}-english`, course_name: "Synthetic English" },
    { id: `${id}-conflict-course`, course_name: "Synthetic Biology" },
    { id: `${id}-unoffered`, course_name: "Synthetic Spanish" },
    { id: `${id}-full-course`, course_name: "Synthetic Art" },
    { id: `${id}-alternate`, course_name: "Synthetic Alternate" },
  ];
  return { students, sections, entries, requests, requestItems, courses, periods: { p2a, p2b, p2daily } };
}
