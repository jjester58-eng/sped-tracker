"use client";
import { useState } from "react";
const demoStudents = [
  { name: "Jordan Rivera", grade: "8", focus: "Reading fluency", progress: "On track", note: "Small-group reading practice; visual checklist" },
  { name: "Taylor Brooks", grade: "10", focus: "Algebra readiness", progress: "Review needed", note: "Chunked directions; guided examples" },
  { name: "Morgan Lee", grade: "6", focus: "Written expression", progress: "Making progress", note: "Speech-to-text; extended time" },
];
export default function DemoPage() {
  const [selected, setSelected] = useState(0);
  const [tab, setTab] = useState("students");
  const student = demoStudents[selected];
  return <main className="marketing-page demo-page">
    <section className="interior-hero demo-heading"><p className="marketing-eyebrow">INTERACTIVE PREVIEW · FICTIONAL DATA ONLY</p><h1>Take a look <em>inside.</em></h1><p>Explore a sample of how ElevatEd can bring student information, schedules, and individualized support into one connected experience. This sandbox uses fictional sample records only and does not connect to district data.</p></section>
    <section className="demo-window">
      <div className="demo-window-bar"><div className="demo-dots"><i/><i/><i/></div><span>ElevatEd · Sample workspace</span><span className="demo-safe-label">SANDBOX</span></div>
      <div className="demo-layout"><aside className="demo-sidebar"><div className="demo-sidebar-brand">✦ ElevatEd</div><p>OVERVIEW</p><button className={tab === "students" ? "active" : ""} onClick={() => setTab("students")}>◫ Student support</button><button className={tab === "schedule" ? "active" : ""} onClick={() => setTab("schedule")}>▦ Scheduling</button><button className={tab === "inclusion" ? "active" : ""} onClick={() => setTab("inclusion")}>◎ Inclusion</button><div className="demo-sidebar-note">Sample district<br/><strong>North Valley ISD</strong></div></aside>
      <div className="demo-content">
        {tab === "students" && <><div className="demo-content-heading"><div><span>STUDENT SUPPORT</span><h2>Student overview</h2></div><span className="demo-sample-badge">Sample data</span></div>
          <div className="demo-stat-grid"><div><small>STUDENTS</small><strong>248</strong><span>Active records</span></div><div><small>GOALS TRACKED</small><strong>612</strong><span>Across all grades</span></div><div><small>REVIEWS DUE</small><strong>18</strong><span>This month</span></div></div>
          <div className="demo-record"><div className="demo-record-heading"><h3>Sample student records</h3><span>Choose a record</span></div><div className="demo-student-list">{demoStudents.map((item,index)=><button key={item.name} className={selected === index ? "selected" : ""} onClick={()=>setSelected(index)}><span className="demo-avatar">{item.name.split(" ").map(part=>part[0]).join("")}</span><span><strong>{item.name}</strong><small>Grade {item.grade} · {item.focus}</small></span><b>›</b></button>)}</div>
          <div className="demo-student-detail"><div><small>SELECTED STUDENT</small><h3>{student.name}</h3><p>Grade {student.grade} · {student.focus}</p></div><span className={student.progress === "Review needed" ? "status-review" : "status-good"}>{student.progress}</span><div className="demo-detail-note"><small>SUPPORT SNAPSHOT</small><p>{student.note}</p></div></div></div></>}
        {tab === "schedule" && <div className="demo-placeholder"><span>▦</span><p>SCHEDULING PREVIEW</p><h2>Plan the whole picture.</h2><p>Coordinate course requests, section counts, teacher assignments, and campus schedules in one workflow.</p><div className="demo-mini-grid"><b>Course requests</b><b>Section planning</b><b>Staff assignments</b><b>Campus schedules</b></div></div>}
        {tab === "inclusion" && <div className="demo-placeholder"><span>◎</span><p>INCLUSION PREVIEW</p><h2>Make support visible.</h2><p>Connect student needs, accommodations, service assignments, and classroom coverage so teams can coordinate with confidence.</p><div className="demo-mini-grid"><b>IEP goals</b><b>Accommodations</b><b>Support coverage</b><b>Progress notes</b></div></div>}
      </div></div>
    </section><p className="demo-disclaimer">This is a product concept preview. All names, counts, and records shown are fictional. No live student or staff data is used.</p>
  </main>;
}