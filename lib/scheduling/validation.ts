export type MeetingPattern = "daily" | "a" | "b";

export type MasterScheduleSlot = {
  id?: string;
  teacher_id: string;
  class_period_id: string;
  period_name?: string | null;
  room?: string | null;
  entry_type?: string;
};

export type StudentScheduleSlot = {
  id?: string;
  student_id: string;
  master_schedule_entry_id?: string | null;
  class_period_id?: string | null;
  period_name?: string | null;
};

export type PlacementIssue = {
  code: "teacher_conflict" | "room_conflict" | "student_conflict" | "section_full";
  message: string;
  conflictingEntryId?: string;
};

function periodIdentity(periodId: string | null | undefined, periodName?: string | null) {
  const raw = (periodName || "").trim();
  const match = raw.match(/^(daily|a(?:\s*day)?|b(?:\s*day)?)\s*[-:·]\s*(.+)$/i);
  if (match) {
    const prefix = match[1].toLowerCase();
    const pattern: MeetingPattern = prefix === "daily" ? "daily" : prefix.startsWith("a") ? "a" : "b";
    return { key: match[2].trim().toLowerCase(), pattern };
  }
  return { key: periodId || raw.toLowerCase(), pattern: "daily" as MeetingPattern };
}

export function meetingSlotsOverlap(
  leftId: string | null | undefined,
  leftName: string | null | undefined,
  rightId: string | null | undefined,
  rightName: string | null | undefined,
) {
  const left = periodIdentity(leftId, leftName);
  const right = periodIdentity(rightId, rightName);
  if (!left.key || left.key !== right.key) return false;
  return left.pattern === "daily" || right.pattern === "daily" || left.pattern === right.pattern;
}

/** Deterministic checks shared by manual placement and future AI-proposed scenarios. */
export function validateMasterSchedulePlacement(
  candidate: MasterScheduleSlot,
  existing: MasterScheduleSlot[],
  ignoreEntryId?: string,
): PlacementIssue[] {
  const peers = existing.filter(entry => !ignoreEntryId || entry.id !== ignoreEntryId);
  const issues: PlacementIssue[] = [];
  const sameSlot = (entry: MasterScheduleSlot) => meetingSlotsOverlap(
    candidate.class_period_id, candidate.period_name, entry.class_period_id, entry.period_name,
  );
  const teacherConflict = peers.find(entry => entry.teacher_id === candidate.teacher_id && sameSlot(entry));
  if (teacherConflict) issues.push({
    code: "teacher_conflict",
    message: "This teacher already has an assignment that overlaps this daily/A-day/B-day period.",
    conflictingEntryId: teacherConflict.id,
  });

  const normalizedRoom = (candidate.room || "").trim().toLowerCase();
  if (normalizedRoom) {
    const roomConflict = peers.find(entry => sameSlot(entry) && (entry.room || "").trim().toLowerCase() === normalizedRoom);
    if (roomConflict) issues.push({
      code: "room_conflict",
      message: "This room is already assigned during an overlapping schedule period.",
      conflictingEntryId: roomConflict.id,
    });
  }
  return issues;
}

export function validateStudentSchedulePlacement(
  studentId: string,
  section: { id: string; class_period_id: string; period_name?: string | null; capacity?: number | null },
  existing: StudentScheduleSlot[],
  sectionEnrollmentCount: number,
): PlacementIssue[] {
  const conflict = existing.find(entry =>
    entry.student_id === studentId &&
    meetingSlotsOverlap(section.class_period_id, section.period_name, entry.class_period_id, entry.period_name)
  );
  if (conflict) return [{
    code: "student_conflict",
    message: "This student already has a class assigned during an overlapping daily/A-day/B-day period.",
    conflictingEntryId: conflict.id,
  }];

  if (typeof section.capacity === "number" && section.capacity > 0 && sectionEnrollmentCount >= section.capacity) {
    return [{ code: "section_full", message: "This section has reached its listed capacity." }];
  }
  return [];
}
