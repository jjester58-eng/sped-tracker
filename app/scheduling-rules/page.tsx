"use client";

import { useEffect, useState } from "react";

type Lock = { id?: string; kind?: string; day?: string; period?: string; details?: string };
type CoachRule = { teacher: string; sport: string; block: "P1 + P2" | "P7 + P8" | "Either"; allowOverride: boolean };
type Offering = { name?: string; sectionLabel?: string; department?: string };
type PracticumRule = { course: string; alignment: "Strong preference" | "Flexible" | "Independent"; allowOverride: boolean };
type TeacherGridRow = { teacher: string; cells?: Record<string, string> };
type DemandRow = { course?: string; line?: string; p2?: string; p3?: string; p4?: string; p5?: string; p6?: string; p7?: string; [key: string]: any };

const YEAR_OPTIONS = ["2026-27", "2027-28", "2028-29"];
const coachKey = (year: string) => "spedtracker-coach-block-rules-" + year;
const practicumKey = (year: string) => "spedtracker-practicum-alignment-rules-" + year;
const assignmentKey = (year: string) => "spedtracker-teacher-course-assignments-" + year;
const teacherGridKey = (year: string) => "spedtracker-master-grid-" + year;
const DEMAND_GRID_KEY = "spedtracker-master-grid-no-teachers";

function read<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; }
  catch { return fallback; }
}

export default function SchedulingRulesPage() {
  const [year, setYear] = useState("2026-27");
  const [loadedYear, setLoadedYear] = useState("");
  const [coachRules, setCoachRules] = useState<CoachRule[]>([]);
  const [practicumRules, setPracticumRules] = useState<PracticumRule[]>([]);
  const [message, setMessage] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideCourse, setOverrideCourse] = useState("");
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    const assignments = read<any[]>(assignmentKey(year), []);
    const coachTeachers = assignments.filter(row => (row.lockedInfo || []).some((lock: Lock) => lock.kind === "Coaching"));
    const savedCoach = read<CoachRule[]>(coachKey(year), []);
    setCoachRules(coachTeachers.map(row => savedCoach.find(rule => rule.teacher === row.teacher) || {
      teacher: row.teacher, sport: (row.lockedInfo || []).find((lock: Lock) => lock.kind === "Coaching")?.details || "",
      block: "Either", allowOverride: true,
    }));
    const offerings = read<Offering[]>("spedtracker-course-offering", []);
    const practicumCourses = offerings.map(row => row.sectionLabel?.trim() || row.name?.trim() || "").filter(name => /practicum/i.test(name));
    const savedPracticum = read<PracticumRule[]>(practicumKey(year), []);
    setPracticumRules(Array.from(new Set(practicumCourses)).map(course => savedPracticum.find(rule => rule.course === course) || {
      course, alignment: "Strong preference", allowOverride: true,
    }));
    setLoadedYear(year);
    setReady(true);
  }, [year]);

  useEffect(() => { if (ready && loadedYear === year) localStorage.setItem(coachKey(year), JSON.stringify(coachRules)); }, [coachRules, ready, loadedYear, year]);
  useEffect(() => { if (ready && loadedYear === year) localStorage.setItem(practicumKey(year), JSON.stringify(practicumRules)); }, [practicumRules, ready, loadedYear, year]);

  const coachCount = coachRules.length;
  const practicumCount = practicumRules.length;

  function updateCoach(index: number, patch: Partial<CoachRule>) {
    setCoachRules(current => current.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  }
  function updatePracticum(index: number, patch: Partial<PracticumRule>) {
    setPracticumRules(current => current.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  }

  function applyCoachSuggestions() {
    const grid = read<TeacherGridRow[]>(teacherGridKey(year), []);
    if (!grid.length) { setMessage("No teacher grid found for " + year + ". Open Master Grid (With Teachers), refresh the teacher list, and try again."); return; }
    let applied = 0;
    const skipped: string[] = [];
    const next = grid.map(row => {
      const rule = coachRules.find(item => item.teacher.trim().toLowerCase() === row.teacher?.trim().toLowerCase());
      if (!rule) return row;
      const candidates = rule.block === "P1 + P2" ? [["p1", "p2"]] : rule.block === "P7 + P8" ? [["p7", "p8"]] : [["p1", "p2"], ["p7", "p8"]];
      const cells = { ...(row.cells || {}) };
      const pair = candidates.find(candidate => candidate.every(slot => !cells[slot]?.trim())) || candidates[0];
      const occupied = pair.filter(slot => cells[slot]?.trim());
      const activity = "Athletics (" + (rule.sport.trim() || "Coaching") + ")";
      if (occupied.length) {
        if (!rule.allowOverride) { skipped.push(rule.teacher + ": " + occupied.join(", ").toUpperCase() + " already has an assignment; override is disabled"); return row; }
        const reason = window.prompt("Manual override for " + rule.teacher + " (" + pair.join(" + ").toUpperCase() + "). Enter the reason to replace existing assignments:");
        if (!reason?.trim()) { skipped.push(rule.teacher + ": manual override cancelled"); return row; }
        const audit = read<any[]>("spedtracker-scheduling-override-audit", []);
        audit.push({ type: "Coach double-block override", teacher: rule.teacher, block: pair.join(" + "), reason: reason.trim(), replaced: occupied.map(slot => ({ period: slot, prior: cells[slot] })), at: new Date().toISOString() });
        localStorage.setItem("spedtracker-scheduling-override-audit", JSON.stringify(audit));
      }
      pair.forEach(slot => { cells[slot] = activity; });
      applied++;
      return { ...row, cells };
    });
    localStorage.setItem(teacherGridKey(year), JSON.stringify(next));
    setMessage("Applied " + applied + " coach block suggestion(s). " + (skipped.length ? "Not applied: " + skipped.join("; ") + "." : "No conflicts found."));
  }

  function applyPracticumSuggestions() {
    const rows = read<DemandRow[]>(DEMAND_GRID_KEY, []);
    if (!rows.length) { setMessage("No demand-only grid rows found. Add/import course lines on Master Grid (No Teachers) first."); return; }
    let applied = 0;
    const skipped: string[] = [];
    const next = rows.map(row => {
      const label = (row.course || row.line || "").trim().toLowerCase();
      const rule = practicumRules.find(item => label.includes(item.course.trim().toLowerCase()));
      if (!rule || rule.alignment === "Independent") return row;
      if (rule.alignment === "Flexible") { skipped.push((row.course || row.line || rule.course) + ": flexible A/B alignment left for manual placement"); return row; }
      const updated = { ...row };
      ([["p2", "p3"], ["p4", "p5"], ["p6", "p7"]] as const).forEach(([a, b]) => {
        const aValue = String(updated[a] || "").trim();
        const bValue = String(updated[b] || "").trim();
        if (!aValue) return;
        if (!bValue) { updated[b] = aValue; applied++; }
        else if (aValue !== bValue) skipped.push((row.course || row.line || rule.course) + ": A/B period mismatch (" + a.toUpperCase() + "/" + b.toUpperCase() + ")");
      });
      return updated;
    });
    localStorage.setItem(DEMAND_GRID_KEY, JSON.stringify(next));
    setMessage("Applied " + applied + " Practicum A/B suggestion(s). " + (skipped.length ? "Existing differences were preserved for manual review: " + skipped.join("; ") + "." : "No mismatches found."));
  }

  function applyManualPracticumOverride() {
    const selectedRule = practicumRules.find(rule => rule.course === overrideCourse);
    if (!overrideEnabled || !overrideReason.trim() || !overrideCourse || !selectedRule?.allowOverride) {
      setMessage("To apply an override, enable manual override, select a course, and enter a reason.");
      return;
    }
    const rows = read<DemandRow[]>(DEMAND_GRID_KEY, []);
    const changed = rows.reduce((count, row) => {
      const label = (row.course || row.line || "").trim().toLowerCase();
      if (!label.includes(overrideCourse.toLowerCase())) return count;
      return count + ([["p2", "p3"], ["p4", "p5"], ["p6", "p7"]] as const).filter(([a, b]) =>
        String(row[a] || "").trim() && String(row[b] || "").trim() && String(row[a] || "").trim() !== String(row[b] || "").trim()
      ).length;
    }, 0);
    const audit = read<any[]>("spedtracker-scheduling-override-audit", []);
    audit.push({ type: "Practicum A/B alignment exception", course: overrideCourse, reason: overrideReason.trim(), mismatchesApproved: changed, at: new Date().toISOString() });
    localStorage.setItem("spedtracker-scheduling-override-audit", JSON.stringify(audit));
    setOverrideReason("");
    setMessage("Manual override recorded for " + changed + " intentional A/B difference(s). Existing placements were left unchanged.");
  }

  return <main className="rulesPage">
    <div className="shell">
      <header className="hero">
        <div><span className="eyebrow">MASTER SCHEDULING · RULES &amp; PREFERENCES</span><h1>Scheduling Rules</h1><p>Configure coach double blocks and Practicum A/B alignment before building or adjusting the master schedule.</p></div>
        <label className="year">School year <select value={year} onChange={e => setYear(e.target.value)}>{YEAR_OPTIONS.map(item => <option key={item}>{item}</option>)}</select></label>
      </header>

      <div className="summary">
        <div><strong>{coachCount}</strong><span>Coaching rules</span></div>
        <div><strong>{practicumCount}</strong><span>Practicum rules</span></div>
        <div><strong>Manual</strong><span>Override available</span></div>
      </div>

      <section className="panel">
        <div className="panelHead"><div><h2>Coach Double-Block Preferences</h2><p>Set a preferred consecutive pair for each coach. The rule only proposes a placement; it does not change locked roster restrictions.</p></div><button onClick={applyCoachSuggestions}>Apply Coach Block Suggestions</button></div>
        {coachRules.length ? <div className="tableWrap"><table><thead><tr><th>Coach</th><th>Sport / Activity</th><th>Preferred block</th><th>Manual override</th></tr></thead><tbody>{coachRules.map((rule, index) => <tr key={rule.teacher}><td><strong>{rule.teacher}</strong></td><td><input value={rule.sport} onChange={e => updateCoach(index, { sport: e.target.value })} placeholder="Football, Golf, Basketball…" /></td><td><select value={rule.block} onChange={e => updateCoach(index, { block: e.target.value as CoachRule["block"] })}><option>Either</option><option>P1 + P2</option><option>P7 + P8</option></select></td><td><label className="check"><input type="checkbox" checked={rule.allowOverride} onChange={e => updateCoach(index, { allowOverride: e.target.checked })}/> Allow manual override</label></td></tr>)}</tbody></table></div> : <div className="empty">No coaching restrictions found in Teacher Course Assignments for {year}. Add a Coaching constraint to a teacher first, then return here.</div>}
        <p className="note">Coach suggestions fill empty cells in Master Grid (With Teachers). If a target cell is occupied, an enabled manual override asks for a reason and records the replaced value. Each coach has an independent block preference.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><h2>Practicum A/B Day Alignment</h2><p>Practicum defaults to Strong preference: when an A-Day period is assigned, the matching B-Day period is filled if blank. Flexible leaves the B-Day placement for manual review; Independent does not align days.</p></div><button onClick={applyPracticumSuggestions}>Apply Practicum A/B Suggestions</button></div>
        {practicumRules.length ? <div className="tableWrap"><table><thead><tr><th>Practicum course</th><th>A/B alignment</th><th>Manual override</th></tr></thead><tbody>{practicumRules.map((rule, index) => <tr key={rule.course}><td><strong>{rule.course}</strong></td><td><select value={rule.alignment} onChange={e => updatePracticum(index, { alignment: e.target.value as PracticumRule["alignment"] })}><option>Strong preference</option><option>Flexible</option><option>Independent</option></select></td><td><label className="check"><input type="checkbox" checked={rule.allowOverride} onChange={e => updatePracticum(index, { allowOverride: e.target.checked })}/> Allow manual override</label></td></tr>)}</tbody></table></div> : <div className="empty">No course names containing “Practicum” were found in Course Offering. Add your Practicum courses there first, then return here.</div>}
        <p className="note">Matching pairs are Period 2 A-Day → Period 3 B-Day, Period 4 A-Day → Period 5 B-Day, and Period 6 A-Day → Period 7 B-Day. Existing B-Day placements are preserved by the suggestion tool.</p>
      </section>

      <section className="panel overridePanel">
        <div><h2>Manual Practicum Override</h2><p>Use this when the B-Day placement intentionally differs from A-Day. The override records the course, reason, date, and number of placements changed.</p></div>
        <label className="check"><input type="checkbox" checked={overrideEnabled} onChange={e => setOverrideEnabled(e.target.checked)}/> Enable manual override</label>
        <div className="overrideFields">
          <label>Practicum course<select value={overrideCourse} onChange={e => setOverrideCourse(e.target.value)}><option value="">Select a course</option>{practicumRules.map(rule => <option key={rule.course}>{rule.course}</option>)}</select></label>
          <label>Reason for override<input value={overrideReason} onChange={e => setOverrideReason(e.target.value)} placeholder="Explain why A/B periods should differ" /></label>
          <button disabled={!overrideEnabled || !overrideCourse || !overrideReason.trim()} onClick={applyManualPracticumOverride}>Apply Override</button>
        </div>
      </section>

      {message && <div className="message" role="status">{message}</div>}
      <div className="caution"><strong>Data note:</strong> These scheduling rules currently save in this browser's local storage, consistent with the existing planning pages. They are not yet shared across campus devices. Coach suggestions and Practicum alignment update the local planning grids; review the result before approving a schedule.</div>
    </div>
    <style jsx>{`
      .rulesPage{min-height:100vh;background:#302d38;color:#f5f1f8;padding:30px;overflow:hidden}.shell{max-width:1500px;margin:0 auto}.hero{display:flex;justify-content:space-between;align-items:end;gap:24px;margin-bottom:22px}.eyebrow{color:#c4a8df;letter-spacing:.14em;font-size:.72rem;font-weight:800}.hero h1{font-size:2.5rem;margin:8px 0}.hero p,.panel p{color:#c9c1d0}.year{display:flex;align-items:center;gap:9px;background:#403a49;border:1px solid #665a76;border-radius:8px;padding:10px 12px;color:#d5cadd;white-space:nowrap}.year select{background:#fff;color:#292431;border:1px solid #81768e;border-radius:5px;padding:6px}.summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:18px}.summary div{background:#3d3945;border:1px solid #5a5263;border-radius:9px;padding:15px}.summary strong{display:block;font-size:1.5rem}.summary span{color:#c9c1d0;font-size:.8rem}.panel{background:#393541;border:1px solid #5a5263;border-radius:12px;padding:20px;margin:16px 0}.panelHead{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:14px}.panel h2{font-size:1.2rem;margin:0 0 6px}.panel p{font-size:.86rem;margin:0}.panel button,.overrideFields button{background:#8064a8;color:#fff;border:1px solid #a98acb;border-radius:7px;padding:10px 14px;font-weight:700;cursor:pointer;white-space:nowrap}.panel button:disabled{opacity:.45;cursor:not-allowed}.tableWrap{overflow:auto;border:1px solid #5a5263;border-radius:8px;margin-top:14px}table{width:100%;border-collapse:collapse;min-width:650px}th{text-align:left;background:#494352;color:#eee;padding:12px;font-size:.75rem}td{padding:10px 12px;border-top:1px solid #514a5b}td input:not([type=checkbox]),td select,.overrideFields input,.overrideFields select{width:100%;min-width:160px;padding:9px;border:1px solid #81768e;border-radius:6px;background:#fff;color:#292431;font:inherit}.check{display:flex;align-items:center;gap:8px;white-space:nowrap;font-size:.82rem}.check input{width:16px;height:16px}.note{font-size:.78rem!important;margin-top:12px!important}.empty{padding:22px;color:#d4c9dd;background:#403a49;border-radius:8px;margin-top:12px;font-size:.85rem}.overridePanel{display:grid;gap:14px}.overrideFields{display:grid;grid-template-columns:minmax(180px,1fr) minmax(260px,2fr) auto;gap:12px;align-items:end}.overrideFields label{display:grid;gap:7px;font-size:.78rem;color:#d8cfe0}.message{padding:13px 16px;background:#403a49;border:1px solid #a98acb;border-radius:8px;margin:16px 0;color:#fff}.caution{margin-top:18px;padding:13px 16px;border-left:3px solid #c39a55;background:#403a36;color:#e5d6c4;font-size:.82rem;line-height:1.5}@media(max-width:800px){.rulesPage{padding:18px}.hero,.panelHead{align-items:flex-start;flex-direction:column}.summary{grid-template-columns:1fr}.overrideFields{grid-template-columns:1fr}.year{white-space:normal}}
    `}</style>
  </main>;
}
