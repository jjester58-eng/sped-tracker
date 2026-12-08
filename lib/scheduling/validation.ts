export type MasterScheduleSlot = {
  id?: string;
  teacher_id: string;
  class_period_id: string;
  room?: string | null;
  entry_type?: string;
};

export type StudentScheduleSlot = {
  id?: string;
  student_id: string;
  master_schedule_entry_id?: string | null;
  class_period_id?: string | null;
};

export type PlacementIssue = {
  code: "teacher_conflict" | "room_conflict" | "student_conflict" | "section_full";
  message: string;
  conflictingEntryId?: string;
};

/**
 * Deterministic checks shared by manual placement and future AI-proposed scenarios.
 * A class_period_id must identify a unique meeting slot in the campus cycle
 * (for example, A-day Period 2 and B-day Period 2 must be distinct slots).
 */
export function validateMasterSchedulePlacement(
  candidate: MasterScheduleSlot,
  existing: MasterScheduleSlot[],
  ignoreEntryId?: string,
): PlacementIssue[] {
  const peers = existing.filter(entry => !ignoreEntryId || entry.id !== ignoreEntryId);
  const issues: PlacementIssue[] = [];
  const teacherConflict = peers.find(entry =>
    entry.teacher_id === candidate.teacher_id &&
    entry.class_period_id === candidate.class_period_id
  );
  if (teacherConflict) issues.push({
    code: "teacher_conflict",
    message: "This teacher already has an assignment during that schedule slot.",
    conflictingEntryId: teacherConflict.id,
  });

  const normalizedRoom = (candidate.room || "").trim().toLowerCase();
  if (normalizedRoom) {
    const roomConflict = peers.find(entry =>
      entry.class_period_id === candidate.class_period_id &&
      (entry.room || "").trim().toLowerCase() === normalizedRoom
    );
    if (roomConflict) issues.push({
      code: "room_conflict",
      message: "This room is already assigned during that schedule slot.",
      conflictingEntryId: roomConflict.id,
    });
  }
  return issues;
}

export function validateStudentSchedulePlacement(
  studentId: string,
  section: { id: string; class_period_id: string; capacity?: number | null },
  existing: StudentScheduleSlot[],
  sectionEnrollmentCount: number,
): PlacementIssue[] {
  const conflict = existing.find(entry =>
    entry.student_id === studentId &&
    entry.class_period_id === section.class_period_id
  );
  if (conflict) return [{
    code: "student_conflict",
    message: "This student already has a class assigned during that schedule slot.",
    conflictingEntryId: conflict.id,
  }];

  if (typeof section.capacity === "number" && section.capacity > 0 && sectionEnrollmentCount >= section.capacity) {
    return [{ code: "section_full", message: "This section has reached its listed capacity." }];
  }
  return [];
}
