export type ReportGoal = {
  id: string;
  goal_number: number | null;
  goal_description: string;
  subject: string | null;
};

export type ReportEntry = {
  id: string;
  goal_id: string | null;
  progress_notes: string | null;
  notes: string | null;
  review_date: string | null;
  created_at: string | null;
  accommodations_used: string | null;
};

export type ReportStudent = { name: string; grade_level: string | null };

function entryDate(entry: ReportEntry) {
  return entry.review_date || entry.created_at?.slice(0, 10) || "";
}

function formatDate(value: string) {
  if (!value) return "Date not recorded";
  const parsed = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function filterProgressEntries(reports: ReportEntry[], startDate: string, endDate: string) {
  return reports.filter((entry) => {
    const date = entryDate(entry);
    if (!date) return !startDate && !endDate;
    return (!startDate || date >= startDate) && (!endDate || date <= endDate);
  });
}

export function buildProgressReportDraft(
  student: ReportStudent,
  goals: ReportGoal[],
  periodEntries: ReportEntry[],
  startDate: string,
  endDate: string,
) {
  const lines = [
    "IEP PROGRESS REPORT",
    `Student: ${student.name}`,
    `Grade: ${student.grade_level || "Not recorded"}`,
    `Reporting period: ${startDate ? formatDate(startDate) : "Beginning of available records"} through ${endDate ? formatDate(endDate) : "Most recent available record"}`,
    "",
  ];

  if (!goals.length) lines.push("No IEP goals are currently available in this record.", "");

  goals.forEach((goal, index) => {
    const evidence = periodEntries
      .filter((entry) => entry.goal_id === goal.id)
      .sort((a, b) => entryDate(a).localeCompare(entryDate(b)));
    lines.push(`GOAL ${goal.goal_number || index + 1}${goal.subject ? ` · ${goal.subject}` : ""}`);
    lines.push(goal.goal_description);
    lines.push(`Evidence entries in this period: ${evidence.length}`);
    if (!evidence.length) {
      lines.push("No progress observations linked to this goal were found for the selected reporting period.");
    } else {
      evidence.forEach((entry) => {
        lines.push(`• ${formatDate(entryDate(entry))}: ${entry.progress_notes || entry.notes || "No narrative notes recorded."}`);
        lines.push(`  Supports documented: ${entry.accommodations_used?.trim() || "None recorded in this entry."}`);
      });
    }
    lines.push("Progress interpretation: Review the evidence above against the goal's measurement criteria. The current record does not contain structured scoring data sufficient to calculate a mastery percentage.");
    lines.push("");
  });

  const unlinked = periodEntries.filter((entry) => !entry.goal_id);
  const unavailableGoal = periodEntries.filter((entry) => entry.goal_id && !goals.some((goal) => goal.id === entry.goal_id));
  lines.push("ADDITIONAL OBSERVATIONS");
  lines.push(`Entries not linked to an IEP goal: ${unlinked.length}`);
  unlinked.forEach((entry) => {
    lines.push(`• ${formatDate(entryDate(entry))}: ${entry.progress_notes || entry.notes || "No narrative notes recorded."}`);
    lines.push(`  Supports documented: ${entry.accommodations_used?.trim() || "None recorded in this entry."}`);
  });
  lines.push(`Entries with a goal link unavailable in this report: ${unavailableGoal.length}`);
  unavailableGoal.forEach((entry) => {
    lines.push(`• ${formatDate(entryDate(entry))}: ${entry.progress_notes || entry.notes || "No narrative notes recorded."}`);
    lines.push(`  Supports documented: ${entry.accommodations_used?.trim() || "None recorded in this entry."}`);
  });
  lines.push("");
  lines.push("CASE MANAGER REVIEW");
  lines.push("Review the evidence, confirm that it reflects the student's current performance, and add the team's interpretation before sharing this report.");
  return lines.join("\n");
}
