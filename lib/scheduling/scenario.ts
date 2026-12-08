import { meetingSlotsOverlap } from "./validation.ts";

export type ScenarioDemandRow = {
  id: string;
  courseOfferingId?: string;
  section: string;
  item: string;
  aDay: string;
  bDay: string;
  studentRequests: string;
  targetSize: string;
  maxSections: string;
  campusNotes: string;
};

export type ScenarioPeriod = {
  id: string;
  name: string;
  sort_order: number | null;
};

export type ScenarioTeacher = { id: string; name: string | null };

export type ScenarioExistingEntry = {
  id: string;
  teacher_id: string;
  class_period_id: string;
  period_name: string;
  entry_type?: string;
};

export type ScenarioPlacement = {
  id: string;
  courseOfferingId?: string;
  course: string;
  department: string;
  sectionNumber: number;
  sectionsRequired: number;
  studentRequests: number;
  targetSize: number;
  periodId: string | null;
  periodName: string | null;
  availableStaffBeforePlacement: number;
  status: "capacity_available" | "staffing_gap" | "no_periods" | "invalid_demand";
  note: string;
};

export type ScheduleScenario = {
  placements: ScenarioPlacement[];
  totalSections: number;
  placedSections: number;
  staffingGaps: number;
  invalidRows: number;
  assumptions: string[];
};

function rotation(name: string) {
  const match = name.match(/^(daily|a(?:\s*day)?|b(?:\s*day)?)\s*[-:·]/i);
  if (!match) return "daily";
  return match[1].toLowerCase() === "daily" ? "daily" : match[1].toLowerCase().startsWith("a") ? "a" : "b";
}

function matchesPreference(period: ScenarioPeriod, preference: string) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/^(daily|a(?:\s*day)?|b(?:\s*day)?)\s*[-:·]\s*/i, "").replace(/^p(?:eriod)?\s*/i, "").replace(/\s+/g, "");
  const wanted = normalize(preference);
  if (!wanted) return true;
  const base = normalize(period.name);
  return normalize(period.id) === wanted || base === wanted || base.includes(wanted);
}

export function buildScheduleScenario(input: {
  demandRows: ScenarioDemandRow[];
  periods: ScenarioPeriod[];
  teachers: ScenarioTeacher[];
  existingEntries: ScenarioExistingEntry[];
}): ScheduleScenario {
  const periods = [...input.periods].sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
  const reserved: Array<{ teacherId: string; periodId: string; periodName: string }> = [];
  const placements: ScenarioPlacement[] = [];
  const assumptions = [
    "This is a draft period-and-staff-capacity scenario, not a publishable master schedule.",
    "One available teacher-capacity slot is provisionally reserved for each proposed section. The row Max Sections value is used as a per-teacher teaching-load ceiling; qualifications and course certifications are not known or checked.",
    "Room inventory, student-level course requests, prerequisites, lunch, travel, and individual student conflicts are not evaluated.",
    "Existing schedule entries are treated as occupied teacher periods. Missing records are not assumed to be available.",
  ];

  for (const row of input.demandRows) {
    const requests = Math.max(0, Number(row.studentRequests) || 0);
    const target = Math.max(0, Number(row.targetSize) || 0);
    if (!row.item.trim() || requests <= 0 || target <= 0) {
      if (row.item.trim() && requests > 0 && target <= 0) {
        placements.push({
          id: row.id + "-invalid", courseOfferingId: row.courseOfferingId, course: row.item, department: row.section, sectionNumber: 0,
          sectionsRequired: 0, studentRequests: requests, targetSize: target, periodId: null,
          periodName: null, availableStaffBeforePlacement: 0, status: "invalid_demand",
          note: "Enter a target class size greater than zero.",
        });
      }
      continue;
    }

    const sectionsRequired = Math.ceil(requests / target);
    const preferences = [row.aDay, row.bDay].filter(Boolean);
    const preferredCandidates = periods.filter(period => {
      if (!preferences.length) return true;
      const pattern = rotation(period.name);
      const allowedPattern = pattern === "daily" || (pattern === "a" && Boolean(row.aDay.trim())) || (pattern === "b" && Boolean(row.bDay.trim()));
      const preferredText = !preferences.length || (pattern === "a"
        ? matchesPreference(period, row.aDay)
        : pattern === "b"
          ? matchesPreference(period, row.bDay)
          : preferences.some(value => matchesPreference(period, value)));
      return allowedPattern && preferredText;
    });
    const usedFallback = preferences.length > 0 && preferredCandidates.length === 0;
    const candidates = preferredCandidates.length ? preferredCandidates : periods;

    for (let sectionNumber = 1; sectionNumber <= sectionsRequired; sectionNumber++) {
      if (!candidates.length) {
        placements.push({
          id: row.id + "-" + sectionNumber, courseOfferingId: row.courseOfferingId, course: row.item, department: row.section, sectionNumber,
          sectionsRequired, studentRequests: requests, targetSize: target, periodId: null, periodName: null,
          availableStaffBeforePlacement: 0, status: "no_periods", note: "No active class periods are configured for this campus.",
        });
        continue;
      }

      const ranked = candidates.map(period => {
        const availableTeachers = input.teachers.filter(teacher => {
          const existingTeachingLoad = input.existingEntries.filter(entry =>
            entry.teacher_id === teacher.id && (entry.entry_type || "teaching") === "teaching"
          ).length;
          const proposedTeachingLoad = reserved.filter(item => item.teacherId === teacher.id).length;
          const loadLimit = Math.max(0, Number(row.maxSections) || 0);
          const withinTeachingLoad = loadLimit <= 0 || existingTeachingLoad + proposedTeachingLoad < loadLimit;
          const occupiedByExisting = input.existingEntries.some(entry =>
            entry.teacher_id === teacher.id &&
            meetingSlotsOverlap(period.id, period.name, entry.class_period_id, entry.period_name)
          );
          const occupiedByDraft = reserved.some(item =>
            item.teacherId === teacher.id &&
            meetingSlotsOverlap(period.id, period.name, item.periodId, item.periodName)
          );
          return withinTeachingLoad && !occupiedByExisting && !occupiedByDraft;
        });
        const draftLoad = placements.filter(item => item.periodId === period.id).length;
        return { period, availableTeachers, draftLoad };
      }).sort((a, b) =>
        b.availableTeachers.length - a.availableTeachers.length ||
        a.draftLoad - b.draftLoad ||
        (a.period.sort_order ?? 999) - (b.period.sort_order ?? 999)
      );

      const chosen = ranked[0];
      const hasStaffCapacity = chosen.availableTeachers.length > 0;
      if (hasStaffCapacity) {
        // Reserve capacity, not a named teacher or a qualification.
        reserved.push({ teacherId: chosen.availableTeachers[0].id, periodId: chosen.period.id, periodName: chosen.period.name });
      }
      placements.push({
        id: row.id + "-" + sectionNumber,
        course: row.item,
        department: row.section,
        sectionNumber,
        sectionsRequired,
        studentRequests: requests,
        targetSize: target,
        periodId: chosen.period.id,
        periodName: chosen.period.name,
        availableStaffBeforePlacement: chosen.availableTeachers.length,
        status: hasStaffCapacity ? "capacity_available" : "staffing_gap",
        note: usedFallback
          ? "The requested A/B slot was not found; this is a fallback period. " + (hasStaffCapacity ? "Staff capacity exists, but course qualification and room still require review." : "No unassigned staff capacity was found here.")
          : hasStaffCapacity
            ? "One staff-capacity slot is available. Course qualification and room still require human review."
            : "No unassigned staff capacity was found in this period; choose another period or add staffing.",
      });
    }
  }

  return {
    placements,
    totalSections: placements.filter(item => item.status !== "invalid_demand").length,
    placedSections: placements.filter(item => item.status === "capacity_available").length,
    staffingGaps: placements.filter(item => item.status === "staffing_gap" || item.status === "no_periods").length,
    invalidRows: placements.filter(item => item.status === "invalid_demand").length,
    assumptions,
  };
}
