"use client";
import { useState } from "react";

const demoStudents = [
  { name: "Jordan Rivera", grade: "8", focus: "Reading fluency", progress: "On track", note: "Small-group reading practice; visual checklist" },
  { name: "Taylor Brooks", grade: "10", focus: "Algebra readiness", progress: "Review needed", note: "Chunked directions; guided examples" },
  { name: "Morgan Lee", grade: "6", focus: "Written expression", progress: "Making progress", note: "Speech-to-text; extended time" },
];
const schedule = [
  { period: "1", course: "English II", teacher: "A. Carter", room: "B214", seats: "22 / 26" },
  { period: "2A", course: "Algebra II", teacher: "M. Patel", room: "C108", seats: "24 / 26" },
  { period: "3B", course: "Chemistry", teacher: "D. Nguyen", room: "D302", seats: "21 / 26" },
  { period: "4A", course: "World History", teacher: "S. Brooks", room: "A116", seats: "25 / 26" },
  { period: "5B", course: "Computer Science", teacher: "J. Ellis", room: "E105", seats: "18 / 24" },
];
const supports = [
  { student: "Jordan Rivera", grade: "8", goal: "Reading fluency", accommodation: "Small-group instruction · visual checklist", owner: "L. Morgan", status: "On track", progress: 72 },
  { student: "Taylor Brooks", grade: "10", goal: "Multi-step problem solving", accommodation: "Chunked directions · guided examples", owner: "R. James", status: "Review needed", progress: 48 },
  { student: "Morgan Lee", grade: "6", goal: "Written expression", accommodation: "Speech-to-text · extended time", owner: "K. Davis", status: "Making progress", progress: 61 },
];
export default function DemoPage() {
  const [selected, setSelected] = useState(0);
  const [tab, setTab] = useState("students");
  const student = demoStudents[selected];
  return <main className="marketing-page demo-page">
    <section className="interior-hero demo-heading"><p className="marketing-eyebrow">INTERACTIVE PREVIEW · FICTIONAL DATA ONLY</p><h1>Take a look <em>inside.</em></h1><p>Explore sample student records, a school schedule, and individualized supports. This sandbox uses fictional sample records only and does not connect to district data.</p></section>
    <section className="demo-window">
      <div className="demo-window-bar"><div className="demo-dots"><i/><i/><i/></div><span>ElevatEd · Sample workspace</span><span className="demo-safe-label">SANDBOX</span></div>
      <div className="demo-layout"><aside className="demo-sidebar"><div className="demo-sidebar-brand">✦ ElevatEd</div><p>OVERVIEW</p><button className={tab === "students" ? "active" : ""} onClick={() => setTab("students")}>◫ Student support</button><button className={tab === "schedule" ? "active" : ""} onClick={() => setTab("schedule")}>▦ Scheduling</button><button className={tab === "inclusion" ? "active" : ""} onClick={() => setTab("inclusion")}>◎ Inclusion</button><div className="demo-sidebar-note">Sample district<br/><strong>North Valley ISD</strong></div></aside>
      <div className="demo-content">
        {tab === "students" && <><div className="demo-content-heading"><div><span>STUDENT SUPPORT</span><h2>Student overview</h2></div><span className="demo-sample-badge">Sample data</span></div>
          <div className="demo-stat-grid"><div><small>STUDENTS</small><strong>248</strong><span>Active records</span></div><div><small>GOALS TRACKED</small><strong>612</strong><span>Across all grades</span></div><div><small>REVIEWS DUE</small><strong>18</strong><span>This month</span></div></div>
          <div className="demo-record"><div className="demo-record-heading"><h3>Sample student records</h3><span>Choose a record</span></div><div className="demo-student-list">{demoStudents.map((item,index)=><button key={item.name} className={selected === index ? "selected" : ""} onClick={()=>setSelected(index)}><span className="demo-avatar">{item.name.split(" ").map(part=>part[0]).join("")}</span><span><strong>{item.name}</strong><small>Grade {item.grade} · {item.focus}</small></span><b>›</b></button>)}</div>
          <div className="demo-student-detail"><div><small>SELECTED STUDENT</small><h3>{student.name}</h3><p>Grade {student.grade} · {student.focus}</p></div><span className={student.progress === "Review needed" ? "status-review" : "status-good"}>{student.progress}</span><div className="demo-detail-note"><small>SUPPORT SNAPSHOT</small><p>{student.note}</p></div></div></div></>}
        {tab === "schedule" && <><div className="demo-content-heading"><div><span>SCHOOL-WIDE PLANNING</span><h2>Master schedule snapshot</h2></div><span className="demo-sample-badge">North Valley HS</span></div><div className="demo-stat-grid"><div><small>SECTIONS</small><strong>86</strong><span>Across the campus</span></div><div><small>COURSE REQUESTS</small><strong>1,246</strong><span>Student selections</span></div><div><small>OPEN SEATS</small><strong>74</strong><span>Current sample view</span></div></div><div className="demo-record"><div className="demo-record-heading"><h3>Sample student schedule</h3><span>Illustrative periods</span></div><div className="demo-table-wrap"><table className="demo-table"><thead><tr><th>Period</th><th>Course</th><th>Teacher</th><th>Room</th><th>Enrollment</th></tr></thead><tbody>{schedule.map(row=><tr key={row.period}><td><strong>{row.period}</strong></td><td>{row.course}</td><td>{row.teacher}</td><td>{row.room}</td><td>{row.seats}</td></tr>)}</tbody></table></div></div></>}
        {tab === "inclusion" && <><div className="demo-content-heading"><div><span>INDIVIDUALIZED SUPPORT</span><h2>Inclusion & progress</h2></div><span className="demo-sample-badge">Sample data</span></div><div className="demo-stat-grid"><div><small>GOALS IN VIEW</small><strong>3</strong><span>Sample caseload</span></div><div><small>SUPPORT PLANS</small><strong>3</strong><span>Accommodation snapshots</span></div><div><small>UPDATES THIS WEEK</small><strong>8</strong><span>Progress entries</span></div></div><div className="demo-support-list">{supports.map(item=><article className="demo-support-card" key={item.student}><div className="demo-support-top"><div><strong>{item.student}</strong><small>Grade {item.grade} · Case manager: {item.owner}</small></div><span className={item.status === "Review needed" ? "status-review" : "status-good"}>{item.status}</span></div><h3>{item.goal}</h3><p>{item.accommodation}</p><div className="demo-progress-label"><span>Progress snapshot</span><strong>{item.progress}%</strong></div><div className="demo-progress-track"><span style={{width:item.progress+"%"}} /></div></article>)}</div></>}
      </div></div>
    </section><p className="demo-disclaimer">This is a product concept preview. All names, counts, schedules, and records are fictional. No live student or staff data is used.</p>
  </main>;
}
