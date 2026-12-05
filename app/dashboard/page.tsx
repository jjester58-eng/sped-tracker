"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

type Status = "Not Started" | "In Progress" | "Blocked" | "Ready for Review" | "Complete";
type Task = { id: string; title: string; phase: string; status: Status; due: string; estimate: string; required: boolean };

const columns: Status[] = ["Not Started", "In Progress", "Blocked", "Ready for Review", "Complete"];
const initialTasks: Task[] = [
  { id:"t1", title:"Confirm school calendar and scheduling cycle", phase:"School Setup", status:"Complete", due:"Jan 12", estimate:"2 days", required:true },
  { id:"t2", title:"Verify periods, A/B day structure, and bell times", phase:"School Setup", status:"Complete", due:"Jan 15", estimate:"3 days", required:true },
  { id:"t3", title:"Review campus constraints and locked periods", phase:"School Setup", status:"In Progress", due:"Jan 19", estimate:"2 days", required:true },
  { id:"t4", title:"Finalize student course requests", phase:"Student Planning", status:"In Progress", due:"Jan 26", estimate:"4–5 days", required:true },
  { id:"t5", title:"Review graduation requirements", phase:"Student Planning", status:"Not Started", due:"Jan 28", estimate:"2 days", required:true },
  { id:"t6", title:"Approve course offerings and target class sizes", phase:"Course Planning", status:"Blocked", due:"Feb 4", estimate:"7–10 days", required:true },
  { id:"t7", title:"Calculate sections needed by course", phase:"Course Planning", status:"Not Started", due:"Feb 9", estimate:"2 days", required:true },
  { id:"t8", title:"Confirm teacher availability and teaching loads", phase:"Staff Planning", status:"Not Started", due:"Feb 16", estimate:"5–7 days", required:true },
  { id:"t9", title:"Review room, lab, and campus assignments", phase:"Resource Planning", status:"Not Started", due:"Feb 20", estimate:"3–5 days", required:true },
  { id:"t10", title:"Build and assign master schedule sections", phase:"Schedule Construction", status:"Not Started", due:"Mar 10", estimate:"10–15 days", required:true },
  { id:"t11", title:"Resolve student, staff, and room conflicts", phase:"Conflict Resolution", status:"Not Started", due:"Mar 24", estimate:"5–7 days", required:true },
  { id:"t12", title:"Run schedule validation checks", phase:"Validation", status:"Not Started", due:"Apr 2", estimate:"3–5 days", required:true },
  { id:"t13", title:"Obtain administrative approval", phase:"Administrative Approval", status:"Not Started", due:"Apr 8", estimate:"2–3 days", required:true },
  { id:"t14", title:"Publish master schedule", phase:"Publishing", status:"Not Started", due:"Apr 12", estimate:"1–2 days", required:true },
];
const phases = [
  ["School Setup","7–10 days"],["Student Planning","4–5 days"],["Course Planning","7–10 days"],["Staff Planning","5–7 days"],["Resource Planning","3–5 days"],["Schedule Construction","10–15 days"],["Conflict Resolution","5–7 days"],["Validation","3–5 days"],["Administrative Approval","2–3 days"],["Publishing","1–2 days"]
] as const;

export default function WorkspaceDashboard() {
  const [tasks, setTasks] = useState(initialTasks);
  const [campus, setCampus] = useState("Weatherford High School");
  const [dragged, setDragged] = useState<string | null>(null);
  const [deadline, setDeadline] = useState("2027-04-12");
  const [phaseDates, setPhaseDates] = useState<Record<string, string>>({});
  const [showCalendar, setShowCalendar] = useState(false);
  const [showBoard, setShowBoard] = useState(true);

  const required = tasks.filter(t => t.required);
  const completed = required.filter(t => t.status === "Complete").length;
  const percent = required.length ? Math.round(completed / required.length * 100) : 0;
  const blocked = tasks.filter(t => t.status === "Blocked").length;
  const suggestedPhaseDates = useMemo(() => {
    const dates: Record<string, string> = {};
    const cursor = new Date(`${deadline}T12:00:00`);
    for (let i = phases.length - 1; i >= 0; i -= 1) {
      const [name, estimate] = phases[i];
      dates[name] = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
      const [minimum, maximum] = estimate.match(/\\d+/g)?.map(Number) ?? [1, 1];
      cursor.setDate(cursor.getDate() - Math.round((minimum + maximum) / 2));
    }
    return dates;
  }, [deadline]);

  const phaseProgress = useMemo(() => phases.map(([name, estimate]) => {
    const group = required.filter(t => t.phase === name);
    const done = group.filter(t => t.status === "Complete").length;
    return { name, estimate, done, total: group.length, percent: group.length ? Math.round(done / group.length * 100) : 0 };
  }), [required]);

  function moveTask(id: string, status: Status) {
    setTasks(current => current.map(task => task.id === id ? { ...task, status } : task));
    setDragged(null);
  }

  return (
    <main className="workspace-dashboard">
      <div className="dashboard-shell">
        <header className="dashboard-welcome">
          <div>
            <p className="dashboard-eyebrow">ELEVATED WORKSPACE</p>
            <h1>Good morning. Let’s move the work forward.</h1>
            <p>Your scheduling, student planning, and student support workspaces in one place.</p>
          </div>
          <div className="dashboard-campus">
            <label htmlFor="campus-choice">Campus</label>
            <select id="campus-choice" value={campus} onChange={e => setCampus(e.target.value)}>
              <option>Weatherford High School</option><option>Hall Middle School</option><option>Other Campus</option>
            </select>
          </div>
        </header>

        <div className="dashboard-preview-note"><strong>Workspace preview</strong><span>Sample scheduling data is shown here. Changes on this preview board are temporary and are not saved to the district database yet.</span></div>

        <section className="dashboard-metrics" aria-label="Scheduling progress">
          <article className="dashboard-metric dashboard-progress-metric">
            <span className="metric-label">SCHEDULING COMPLETE</span>
            <div className="metric-main"><strong>{percent}%</strong><span>{completed} of {required.length} required checkpoints</span></div>
            <div className="progress-track"><span style={{width: percent + "%"}} /></div>
            <small>Optional tasks do not affect completion.</small>
          </article>
          <article className="dashboard-metric"><span className="metric-label">BLOCKED ITEMS</span><strong>{blocked}</strong><small>Need attention before work can proceed</small></article>
          <article className="dashboard-metric"><span className="metric-label">TARGET DEADLINE</span><strong>Apr 12</strong><small>Master schedule completion target</small></article>
          <article className="dashboard-metric"><span className="metric-label">READINESS</span><strong className="readiness-text">In progress</strong><small>Validation and approval are still ahead</small></article>
        </section>

        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div><p className="dashboard-eyebrow">SCHEDULE BUILDER</p><h2>Scheduling workflow</h2><p>Move checkpoints across the board as work progresses.</p></div>
            <div className="dashboard-actions"><button className="dashboard-button secondary" onClick={() => setShowCalendar(v => !v)}>{showCalendar ? "Hide milestones" : "Milestones calendar"}</button><button className="dashboard-button" onClick={() => setShowBoard(v => !v)}>{showBoard ? "Hide board" : "Show board"}</button></div>
          </div>

          {showCalendar && <div className="milestone-panel">
            <div className="milestone-panel-head"><div><h3>Scheduling milestones</h3><p>Set the district's own target date. Estimated phase durations are planning guidance.</p></div><label>Master schedule deadline<input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} /></label></div>
            <div className="milestone-list">
              {phases.map(([name, estimate], i) => <div className="milestone-row" key={name}><span className="milestone-index">{String(i+1).padStart(2,"0")}</span><strong>{name}</strong><span>{estimate}</span><label className="milestone-date-field"><span className="sr-only">Target date for {name}</span><input type="date" value={phaseDates[name] || suggestedPhaseDates[name] || deadline} onChange={e => setPhaseDates(current => ({ ...current, [name]: e.target.value }))} aria-label={`Target date for ${name}`} /></label></div>)}
            </div>
            <p className="milestone-footnote">Suggested phase target dates are calculated backward from the deadline using the midpoint of each estimate. You can change any date; real scheduling phases may overlap.</p>
          </div>}

          {showBoard && <div className="kanban-board">
            {columns.map(status => {
              const items = tasks.filter(task => task.status === status);
              return <section className="kanban-column" key={status} onDragOver={e => e.preventDefault()} onDrop={() => dragged && moveTask(dragged,status)}>
                <div className="kanban-column-head"><h3>{status}</h3><span>{items.length}</span></div>
                <div className="kanban-cards">
                  {items.map(task => <article className={"kanban-card status-" + status.toLowerCase().replaceAll(" ","-")} key={task.id} draggable onDragStart={() => setDragged(task.id)} onDragEnd={() => setDragged(null)}>
                    <div className="kanban-card-meta"><span>{task.phase}</span>{task.required && <span className="required-tag">Required</span>}</div>
                    <h4>{task.title}</h4>
                    <div className="kanban-card-footer"><span>◷ {task.estimate}</span><span>Due {task.due}</span></div>
                    <label className="move-task-label">Move checkpoint<select value={task.status} onChange={e => moveTask(task.id,e.target.value as Status)} aria-label={"Move " + task.title}><option>Not Started</option><option>In Progress</option><option>Blocked</option><option>Ready for Review</option><option>Complete</option></select></label>
                  </article>)}
                  {items.length === 0 && <div className="kanban-empty">Drop a checkpoint here</div>}
                </div>
              </section>;
            })}
          </div>}
        </section>

        <section className="dashboard-section phase-section">
          <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">PHASE OVERVIEW</p><h2>Progress by phase</h2><p>Required checkpoints determine each phase's completion.</p></div></div>
          <div className="phase-grid">{phaseProgress.map((phase,i)=><article className="phase-card" key={phase.name}><div><span>PHASE {i+1}</span><strong>{phase.percent}%</strong></div><h3>{phase.name}</h3><div className="progress-track"><span style={{width:phase.percent+"%"}} /></div><small>{phase.done}/{phase.total} required · Est. {phase.estimate}</small></article>)}</div>
        </section>

        <section className="dashboard-shortcuts">
          <div><p className="dashboard-eyebrow">YOUR WORKSPACES</p><h2>Continue where you left off</h2></div>
          <div className="shortcut-grid">
            <Link href="/master-schedule">Master Schedule <span>↗</span></Link><Link href="/master-grid">Master Grid <span>↗</span></Link><Link href="/students">Student Management <span>↗</span></Link><Link href="/inclusion-support">Inclusion Support <span>↗</span></Link><Link href="/course-selection-admin">Course Planning <span>↗</span></Link><Link href="/platform-admin">Platform Administration <span>↗</span></Link>
          </div>
        </section>
        <footer className="dashboard-footer"><span>ElevatEd</span><span>Built for Teachers. By Teachers.</span></footer>
      </div>
    </main>
  );
}
