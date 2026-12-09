"use client";

import { useMemo, useState } from "react";

type Goal = {
  id: string;
  goal_number: number | null;
  goal_description: string;
  subject: string | null;
};

type ProgressEntry = {
  id: string;
  goal_id: string | null;
  progress_notes: string | null;
  notes: string | null;
  review_date: string | null;
  created_at: string | null;
  accommodations_used: string | null;
  teacher_id: string | null;
  class_period: string | null;
};

type Student = { id: string; name: string; grade_level: string | null };

type Props = {
  student: Student;
  goals: Goal[];
  reports: ProgressEntry[];
};

function entryDate(entry: ProgressEntry) {
  return entry.review_date || entry.created_at?.slice(0, 10) || "";
}

function formatDate(value: string) {
  if (!value) return "Date not recorded";
  const parsed = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function IEPProgressReportCenter({ student, goals, reports }: Props) {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [draft, setDraft] = useState("");
  const [generated, setGenerated] = useState(false);

  const periodEntries = useMemo(() => reports.filter((entry) => {
    const date = entryDate(entry);
    if (!date) return !startDate && !endDate;
    return (!startDate || date >= startDate) && (!endDate || date <= endDate);
  }), [reports, startDate, endDate]);

  const buildDraft = () => {
    const lines = [
      `IEP PROGRESS REPORT`,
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
          if (entry.accommodations_used?.trim()) lines.push(`  Supports documented: ${entry.accommodations_used}`);
          else lines.push("  Supports documented: None recorded in this entry.");
        });
      }
      lines.push("Progress interpretation: Review the evidence above against the goal's measurement criteria. The current record does not contain structured scoring data sufficient to calculate a mastery percentage.");
      lines.push("");
    });

    const unlinked = periodEntries.filter((entry) => !entry.goal_id);
    lines.push("ADDITIONAL OBSERVATIONS");
    lines.push(`Entries not linked to an IEP goal: ${unlinked.length}`);
    unlinked.forEach((entry) => lines.push(`• ${formatDate(entryDate(entry))}: ${entry.progress_notes || entry.notes || "No narrative notes recorded."}`));
    lines.push("");
    lines.push("CASE MANAGER REVIEW");
    lines.push("Review the evidence, confirm that it reflects the student's current performance, and add the team's interpretation before sharing this report.");
    return lines.join("\n");
  };

  const generate = () => {
    setDraft(buildDraft());
    setGenerated(true);
  };

  return (
    <section style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: "1rem", padding: "1.35rem", marginBottom: "1.5rem", boxShadow: "0 1px 3px rgba(0,0,0,.04)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#4338ca", fontSize: ".72rem", fontWeight: 800, letterSpacing: ".07em", textTransform: "uppercase" }}>IEP reporting workflow</div>
          <h2 style={{ color: "#0f172a", fontSize: "1.2rem", fontWeight: 800, margin: ".25rem 0" }}>Progress Reporting Center</h2>
          <p style={{ color: "#475569", fontSize: ".86rem", margin: 0 }}>Build an editable, evidence-based draft for {student.name}. Nothing is submitted or saved automatically.</p>
        </div>
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
          <button type="button" onClick={generate} style={{ background: "#3730a3", color: "#fff", border: 0, borderRadius: ".55rem", padding: ".65rem .9rem", fontWeight: 700, cursor: "pointer" }}>Generate report draft</button>
          {generated && <button type="button" onClick={() => window.print()} style={{ background: "#f1f5f9", color: "#334155", border: "1px solid #cbd5e1", borderRadius: ".55rem", padding: ".65rem .9rem", fontWeight: 700, cursor: "pointer" }}>Print draft</button>}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "end", gap: ".8rem", flexWrap: "wrap", marginTop: "1rem", padding: ".85rem", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: ".7rem" }}>
        <label style={{ display: "grid", gap: ".25rem", color: "#475569", fontSize: ".78rem", fontWeight: 700 }}>Reporting period begins<input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setGenerated(false); }} style={{ padding: ".5rem", border: "1px solid #cbd5e1", borderRadius: ".45rem", color: "#0f172a", background: "#fff" }} /></label>
        <label style={{ display: "grid", gap: ".25rem", color: "#475569", fontSize: ".78rem", fontWeight: 700 }}>Reporting period ends<input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setGenerated(false); }} style={{ padding: ".5rem", border: "1px solid #cbd5e1", borderRadius: ".45rem", color: "#0f172a", background: "#fff" }} /></label>
        <div style={{ color: "#334155", fontSize: ".82rem", paddingBottom: ".45rem" }}><strong>{periodEntries.length}</strong> evidence entr{periodEntries.length === 1 ? "y" : "ies"} · <strong>{goals.length}</strong> IEP goals</div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: ".65rem", marginTop: ".85rem" }}>
        {goals.map((goal, index) => {
          const count = periodEntries.filter((entry) => entry.goal_id === goal.id).length;
          return <div key={goal.id} style={{ border: "1px solid #e2e8f0", borderRadius: ".65rem", padding: ".75rem" }}>
            <div style={{ color: "#1d4ed8", fontSize: ".75rem", fontWeight: 800 }}>Goal #{goal.goal_number || index + 1}</div>
            <div style={{ color: "#334155", fontSize: ".8rem", lineHeight: 1.45, margin: ".25rem 0 .5rem" }}>{goal.goal_description}</div>
            <div style={{ color: count ? "#166534" : "#9a3412", fontSize: ".75rem", fontWeight: 700 }}>{count ? `${count} linked observation(s)` : "No linked evidence in this period"}</div>
          </div>;
        })}
      </div>

      {generated && <div style={{ marginTop: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: ".5rem", alignItems: "center", marginBottom: ".4rem", flexWrap: "wrap" }}>
          <label htmlFor="iep-report-draft" style={{ color: "#0f172a", fontWeight: 800, fontSize: ".9rem" }}>Editable report draft</label>
          <span style={{ color: "#64748b", fontSize: ".72rem" }}>Draft only · case manager review required</span>
        </div>
        <textarea id="iep-report-draft" value={draft} onChange={(e) => setDraft(e.target.value)} rows={18} style={{ width: "100%", boxSizing: "border-box", padding: "1rem", border: "1px solid #cbd5e1", borderRadius: ".65rem", color: "#0f172a", background: "#fff", fontFamily: "inherit", fontSize: ".86rem", lineHeight: 1.6, whiteSpace: "pre-wrap" }} />
        <p style={{ color: "#64748b", fontSize: ".75rem", lineHeight: 1.5, margin: ".5rem 0 0" }}>This draft organizes existing notes and recorded supports. It does not determine mastery, infer missing scores, or replace the IEP team's professional judgment.</p>
      </div>}
    </section>
  );
}
