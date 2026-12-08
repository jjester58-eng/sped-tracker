import { meetingSlotsOverlap } from "./validation";

export type ReviewStudent = { id: string; name: string; grade_level?: string | null };
export type ReviewSection = { id: string; course_offering_id: string | null; class_period_id: string; period_name: string; capacity: number | null };
export type ReviewScheduleEntry = { id: string; student_id: string; course_offering_id: string | null; master_schedule_entry_id: string | null; class_period_id: string | null; period_name: string; course_name: string };
export type ReviewRequest = { id: string; student_id: string };
export type ReviewRequestItem = { id: string; request_id: string; course_offering_id: string; choice_type: string };
export type ReviewCourse = { id: string; course_name: string };

export type ScheduleReview = {
  conflicts: Array<{ student: ReviewStudent; first: ReviewScheduleEntry; second: ReviewScheduleEntry }>;
  missing: Array<{ student: ReviewStudent; course: ReviewCourse | undefined; reason: string }>;
  capacity: Array<{ section: ReviewSection; enrolled: number; percent: number; over: boolean }>;
  ready: ReviewStudent[];
  incompleteStudentIds: Set<string>;
};

export function buildScheduleReview(input: {
  students: ReviewStudent[];
  sections: ReviewSection[];
  entries: ReviewScheduleEntry[];
  requests: ReviewRequest[];
  requestItems: ReviewRequestItem[];
  courses: ReviewCourse[];
}): ScheduleReview {
  const { students, sections, entries, requests, requestItems, courses } = input;
  const studentById = new Map(students.map(student => [student.id, student]));
  const conflicts: ScheduleReview["conflicts"] = [];
  const byStudent = new Map<string, ReviewScheduleEntry[]>();
  for (const entry of entries) byStudent.set(entry.student_id, [...(byStudent.get(entry.student_id) || []), entry]);
  for (const [studentId, assigned] of byStudent) {
    const student = studentById.get(studentId);
    if (!student) continue;
    for (let i = 0; i < assigned.length; i++) for (let j = i + 1; j < assigned.length; j++) {
      const first = assigned[i], second = assigned[j];
      if (first.class_period_id && second.class_period_id && meetingSlotsOverlap(first.class_period_id, first.period_name, second.class_period_id, second.period_name)) {
        conflicts.push({ student, first, second });
      }
    }
  }

  const assignedKeys = new Set<string>();
  for (const entry of entries) {
    if (entry.course_offering_id) assignedKeys.add(entry.student_id + ":" + entry.course_offering_id);
    if (entry.master_schedule_entry_id) {
      const linked = sections.find(section => section.id === entry.master_schedule_entry_id);
      if (linked?.course_offering_id) assignedKeys.add(entry.student_id + ":" + linked.course_offering_id);
    }
  }
  const requestById = new Map(requests.map(request => [request.id, request]));
  const missing: ScheduleReview["missing"] = [];
  const requiredItemsByStudent = new Map<string, ReviewRequestItem[]>();
  for (const item of requestItems.filter(item => item.choice_type !== "alternate")) {
    const request = requestById.get(item.request_id);
    if (!request) continue;
    requiredItemsByStudent.set(request.student_id, [...(requiredItemsByStudent.get(request.student_id) || []), item]);
    if (assignedKeys.has(request.student_id + ":" + item.course_offering_id)) continue;
    const matching = sections.filter(section => section.course_offering_id === item.course_offering_id);
    const open = matching.some(section => section.capacity == null || entries.filter(entry => entry.master_schedule_entry_id === section.id).length < section.capacity);
    missing.push({
      student: studentById.get(request.student_id) || { id: request.student_id, name: "Student record unavailable" },
      course: courses.find(course => course.id === item.course_offering_id),
      reason: !matching.length ? "No linked master schedule section" : open ? "Not assigned yet" : "All matching sections are full",
    });
  }

  const capacity = sections.flatMap(section => {
    if (section.capacity == null || section.capacity <= 0) return [];
    const enrolled = entries.filter(entry => entry.master_schedule_entry_id === section.id || entry.course_offering_id === section.course_offering_id).filter((entry, index, all) => all.findIndex(other => other.student_id === entry.student_id) === index).length;
    const percent = Math.round(enrolled / section.capacity * 100);
    return percent >= 90 || enrolled > section.capacity ? [{ section, enrolled, percent, over: enrolled > section.capacity }] : [];
  });
  const conflictedIds = new Set(conflicts.map(conflict => conflict.student.id));
  const missingIds = new Set(missing.map(item => item.student.id));
  const ready = students.filter(student => (requiredItemsByStudent.get(student.id)?.length || 0) > 0 && !missingIds.has(student.id) && !conflictedIds.has(student.id));
  const incompleteStudentIds = new Set([...missingIds, ...conflictedIds]);
  return { conflicts, missing, capacity, ready, incompleteStudentIds };
}
