export type SpedCourseSelection = {
  student_id: string;
  course_offering_id: string;
  choice_type: string;
};

export type SpedSchedulingNeed = {
  id: string;
  student_id: string;
  kind: "accommodation" | "inclusion" | "service";
  label: string;
  course_offering_id?: string | null;
  applies_to_all_courses?: boolean;
  weekly_minutes?: number | null;
};

export type StudentCourseSupportOverlay = {
  student_id: string;
  course_offering_id: string;
  accommodations: string[];
  inclusionSupports: string[];
  services: Array<{ id: string; label: string; weekly_minutes: number | null }>;
};

export type CourseSpedDemand = {
  course_offering_id: string;
  studentsWithAccommodations: number;
  studentsNeedingInclusion: number;
  studentsWithServices: number;
  explicitlyAssignedServiceMinutes: number;
};

export type SpedCoursePlanningOverlay = {
  studentCourseOverlays: StudentCourseSupportOverlay[];
  courseDemand: CourseSpedDemand[];
  needsWithoutCourseMapping: SpedSchedulingNeed[];
};

/**
 * Adds explicitly documented IEP supports to requested course placements.
 *
 * This is a planning aid, not an IEP compliance determination. A need is only
 * attached to a course when it names that course offering or explicitly says
 * it applies to all of the student's requested courses. Service minutes are
 * counted only when the service is explicitly tied to one course offering;
 * all-course minutes are not duplicated across a student's schedule.
 */
export function buildSpedCoursePlanningOverlay(input: {
  selections: SpedCourseSelection[];
  needs: SpedSchedulingNeed[];
}): SpedCoursePlanningOverlay {
  const selectionKeys = new Set<string>();
  const selections = input.selections.filter(selection => {
    if (!selection.student_id || !selection.course_offering_id) return false;
    if (selection.choice_type.toLowerCase() === "alternate") return false;
    const key = `${selection.student_id}::${selection.course_offering_id}`;
    if (selectionKeys.has(key)) return false;
    selectionKeys.add(key);
    return true;
  });

  const overlays = new Map<string, StudentCourseSupportOverlay>();
  for (const selection of selections) {
    const key = `${selection.student_id}::${selection.course_offering_id}`;
    overlays.set(key, {
      student_id: selection.student_id,
      course_offering_id: selection.course_offering_id,
      accommodations: [],
      inclusionSupports: [],
      services: [],
    });
  }

  const needsWithoutCourseMapping: SpedSchedulingNeed[] = [];
  for (const need of input.needs) {
    if (!need.student_id || !need.label.trim()) continue;
    const targets = selections.filter(selection =>
      selection.student_id === need.student_id &&
      (need.course_offering_id
        ? selection.course_offering_id === need.course_offering_id
        : need.applies_to_all_courses === true),
    );

    if (!targets.length) {
      needsWithoutCourseMapping.push(need);
      continue;
    }

    for (const target of targets) {
      const overlay = overlays.get(`${target.student_id}::${target.course_offering_id}`);
      if (!overlay) continue;
      if (need.kind === "accommodation") overlay.accommodations.push(need.label);
      if (need.kind === "inclusion") overlay.inclusionSupports.push(need.label);
      if (need.kind === "service") {
        overlay.services.push({
          id: need.id,
          label: need.label,
          weekly_minutes: need.course_offering_id === target.course_offering_id
            ? (need.weekly_minutes ?? null)
            : null,
        });
      }
    }
  }

  const courseMap = new Map<string, CourseSpedDemand>();
  for (const overlay of overlays.values()) {
    const row = courseMap.get(overlay.course_offering_id) || {
      course_offering_id: overlay.course_offering_id,
      studentsWithAccommodations: 0,
      studentsNeedingInclusion: 0,
      studentsWithServices: 0,
      explicitlyAssignedServiceMinutes: 0,
    };
    if (overlay.accommodations.length) row.studentsWithAccommodations += 1;
    if (overlay.inclusionSupports.length) row.studentsNeedingInclusion += 1;
    if (overlay.services.length) row.studentsWithServices += 1;
    row.explicitlyAssignedServiceMinutes += overlay.services.reduce(
      (total, service) => total + (service.weekly_minutes || 0), 0,
    );
    courseMap.set(overlay.course_offering_id, row);
  }

  return {
    studentCourseOverlays: [...overlays.values()],
    courseDemand: [...courseMap.values()].sort((a, b) =>
      a.course_offering_id.localeCompare(b.course_offering_id),
    ),
    needsWithoutCourseMapping,
  };
}
