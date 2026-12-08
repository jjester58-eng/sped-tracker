export type CourseDemandRequest = { id: string; status: string };
export type CourseDemandItem = { request_id: string; course_offering_id: string; choice_type: string };
export type CourseDemandCatalogItem = {
  id: string;
  course_name: string;
  course_code?: string | null;
  department?: string | null;
  subject?: string | null;
  period_rule?: string | null;
  schedule_model?: string | null;
  prerequisites?: string | null;
};

export type ImportedCourseDemand = {
  id: string;
  courseOfferingId: string;
  source: "student_requests";
  section: string;
  item: string;
  aDay: string;
  bDay: string;
  startTime: string;
  endTime: string;
  studentRequests: string;
  targetSize: string;
  maxSections: string;
  campusNotes: string;
};

const demandStatuses = new Set(["submitted", "under_review", "approved", "scheduled"]);

export function aggregateStudentCourseDemand(
  requests: CourseDemandRequest[],
  items: CourseDemandItem[],
  catalog: CourseDemandCatalogItem[],
): ImportedCourseDemand[] {
  const eligibleRequests = new Set(requests.filter(row => demandStatuses.has(row.status)).map(row => row.id));
  const counts = new Map<string, { primary: Set<string>; alternate: Set<string> }>();
  for (const item of items) {
    if (!eligibleRequests.has(item.request_id)) continue;
    const count = counts.get(item.course_offering_id) || { primary: new Set<string>(), alternate: new Set<string>() };
    (item.choice_type === "alternate" ? count.alternate : count.primary).add(item.request_id);
    counts.set(item.course_offering_id, count);
  }
  return catalog.flatMap(course => {
    const count = counts.get(course.id);
    const primaryCount = count?.primary.size || 0;
    if (!primaryCount) return [];
    const alternateCount = count?.alternate.size || 0;
    return [{
      id: "request-demand-" + course.id,
      courseOfferingId: course.id,
      source: "student_requests" as const,
      section: course.department || course.subject || "",
      item: course.course_name + (course.course_code ? " (" + course.course_code + ")" : ""),
      aDay: "",
      bDay: "",
      startTime: "",
      endTime: "",
      studentRequests: String(primaryCount),
      targetSize: "25",
      maxSections: "6",
      campusNotes: [
        course.period_rule,
        course.schedule_model,
        course.prerequisites ? "Prerequisite: " + course.prerequisites : "",
        alternateCount ? "Alternate requests: " + alternateCount : "",
      ].filter(Boolean).join(" · "),
    }];
  });
}

function parseGrade(value: string | null | undefined): number | null {
  const match = (value || "").match(/\d{1,2}/);
  return match ? Number(match[0]) : null;
}

export function isCourseGradeEligible(gradeLevels: string[] | null | undefined, studentGrade: string | null | undefined): boolean {
  const grade = parseGrade(studentGrade);
  if (grade === null || !gradeLevels?.length) return true;
  return gradeLevels.some(value => {
    const range = value.match(/^\s*(\d{1,2})\s*[-–]\s*(\d{1,2})\s*$/);
    if (range) return grade >= Number(range[1]) && grade <= Number(range[2]);
    const listedGrade = parseGrade(value);
    return listedGrade === null || listedGrade === grade;
  });
}
