import test from "node:test";
import assert from "node:assert/strict";
import { buildProgressReportDraft, filterProgressEntries } from "../lib/iepProgressReport.ts";

const goals = [
  { id: "goal-reading", goal_number: 1, goal_description: "Read a passage with support.", subject: "Reading" },
  { id: "goal-writing", goal_number: 2, goal_description: "Write a complete paragraph.", subject: "Writing" },
];

const reports = [
  { id: "before", goal_id: "goal-reading", progress_notes: "Before period", notes: null, review_date: "2026-02-28", created_at: null, accommodations_used: null },
  { id: "start", goal_id: "goal-reading", progress_notes: "At period start", notes: null, review_date: "2026-03-01", created_at: null, accommodations_used: "Read aloud" },
  { id: "end", goal_id: "goal-reading", progress_notes: "At period end", notes: null, review_date: null, created_at: "2026-03-31T17:30:00Z", accommodations_used: "Extra time, graphic organizer" },
  { id: "after", goal_id: "goal-reading", progress_notes: "After period", notes: null, review_date: "2026-04-01", created_at: null, accommodations_used: null },
  { id: "undated", goal_id: null, progress_notes: "No date recorded", notes: null, review_date: null, created_at: null, accommodations_used: "Frequent breaks" },
  { id: "unlinked", goal_id: null, progress_notes: "General classroom observation", notes: null, review_date: "2026-03-12", created_at: null, accommodations_used: "Preferential seating" },
  { id: "unavailable-goal", goal_id: "goal-hidden", progress_notes: "Retain this entry", notes: null, review_date: "2026-03-15", created_at: null, accommodations_used: "Chunked directions" },
];

test("period filtering includes both date boundaries and uses created_at when review_date is absent", () => {
  const entries = filterProgressEntries(reports, "2026-03-01", "2026-03-31");
  assert.deepEqual(entries.map((entry) => entry.id), ["start", "end", "unlinked", "unavailable-goal"]);
});

test("undated records are retained only when no date range is applied", () => {
  assert.equal(filterProgressEntries(reports, "", "").some((entry) => entry.id === "undated"), true);
  assert.equal(filterProgressEntries(reports, "2026-03-01", "").some((entry) => entry.id === "undated"), false);
});

test("draft groups goal evidence, lists unlinked and unmatched goal references, and includes accommodations", () => {
  const entries = filterProgressEntries(reports, "2026-03-01", "2026-03-31");
  const draft = buildProgressReportDraft({ name: "Fictional Student", grade_level: "5" }, goals, entries, "2026-03-01", "2026-03-31");
  assert.match(draft, /Student: Fictional Student/);
  assert.match(draft, /GOAL 1 · Reading/);
  assert.match(draft, /At period start/);
  assert.match(draft, /At period end/);
  assert.match(draft, /Supports documented: Extra time, graphic organizer/);
  assert.match(draft, /Entries not linked to an IEP goal: 1/);
  assert.match(draft, /Preferential seating/);
  assert.match(draft, /Entries with a goal link unavailable in this report: 1/);
  assert.match(draft, /Retain this entry/);
  assert.match(draft, /Chunked directions/);
  assert.match(draft, /No progress observations linked to this goal/);
  assert.doesNotMatch(draft, /\b\d+%\s*(?:mastery|progress)/i);
});
