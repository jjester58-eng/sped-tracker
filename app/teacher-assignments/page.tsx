"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./teacher-assignments.module.css";
import CsvDataTools from "../components/CsvDataTools";

type Assignment = {
  id: string;
  departments: string;
  teacher: string;
  prepCourses: [string, string, string, string];
  prepSections: [string, string, string, string];
  targetLoad: string;
  lockedInfo: LockedInfo[];
};

type LockedInfo = { id: string; kind: "Coaching" | "PLC" | "Conference" | "Travel" | "Other"; day: "Both" | "A Day" | "B Day"; period: string; details: string };

type DemandRow = { item?: string; section?: string; studentRequests?: string; targetSize?: string; maxSections?: string };
const DEMAND_KEY = "spedtracker-master-schedule-demand";
const ASSIGNMENT_KEY = "spedtracker-teacher-course-assignments";

function newAssignment(): Assignment {
  return {
    id: `teacher-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    departments: "", teacher: "",
    prepCourses: ["", "", "", ""],
    prepSections: ["", "", "", ""],
    targetLoad: "6", lockedInfo: [],
  };
}

export default function TeacherAssignmentsPage() {
  const [year, setYear] = useState("2026-27");
  const [rows, setRows] = useState<Assignment[]>([]);
  const [courses, setCourses] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${ASSIGNMENT_KEY}-${year}`);
      setRows(saved ? (JSON.parse(saved) as Assignment[]).map(row => ({ ...row, lockedInfo: row.lockedInfo || [] })) : []);
      const demand = localStorage.getItem(`${DEMAND_KEY}-${year}`);
      const parsed = demand ? JSON.parse(demand) as DemandRow[] : [];
      setCourses(Array.from(new Set(parsed.map(row => row.item?.trim()).filter((v): v is string => Boolean(v)))).sort());
    } catch {
      setRows([]);
      setCourses([]);
    }
    setReady(true);
  }, [year]);

  useEffect(() => {
    if (ready) localStorage.setItem(`${ASSIGNMENT_KEY}-${year}`, JSON.stringify(rows));
  }, [rows, ready, year]);

  const totals = useMemo(() => rows.reduce((sum, row) => {
    const assigned = row.prepSections.reduce((n, value) => n + Math.max(0, Number(value) || 0), 0);
    const target = Math.max(0, Number(row.targetLoad) || 0);
    sum.assigned += assigned;
    sum.target += target;
    sum.remaining += target - assigned;
    return sum;
  }, { assigned: 0, target: 0, remaining: 0 }), [rows]);

  const csvHeaders = ["Department(s)","Teacher Name","Prep 1 Course","Prep 1 Sections","Prep 2 Course","Prep 2 Sections","Prep 3 Course","Prep 3 Sections","Prep 4 Course","Prep 4 Sections","Target Load","Locked Constraints (JSON)"];
  function importRows(records:Record<string,string>[],mode:"append"|"replace"){
    const imported=records.map(record=>{
      let locks:LockedInfo[]=[];
      try{const parsed=JSON.parse(record["Locked Constraints (JSON)"]||"[]");if(Array.isArray(parsed))locks=parsed.map((lock:any)=>({id:`lock-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,kind:lock.kind||"Other",day:lock.day||"A Day",period:lock.period||"P1",details:lock.details||""}));}catch{locks=[];}
      return {id:`teacher-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,departments:record["Department(s)"]||"",teacher:record["Teacher Name"]||"",prepCourses:[record["Prep 1 Course"]||"",record["Prep 2 Course"]||"",record["Prep 3 Course"]||"",record["Prep 4 Course"]||""] as [string,string,string,string],prepSections:[record["Prep 1 Sections"]||"0",record["Prep 2 Sections"]||"0",record["Prep 3 Sections"]||"0",record["Prep 4 Sections"]||"0"] as [string,string,string,string],targetLoad:record["Target Load"]||"6",lockedInfo:locks};
    }).filter(row=>row.teacher.trim());
    setRows(current=>mode==="append"?[...current,...imported]:imported);
  }

  function updateRow(id: string, patch: Partial<Assignment>) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  function addLockedInfo(id: string) {
    setRows(current => current.map(row => row.id === id ? { ...row, lockedInfo: [...row.lockedInfo, { id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, kind: "Other", day: "A Day", period: "P1", details: "" }] } : row));
  }

  function updateLockedInfo(id: string, lockId: string, patch: Partial<LockedInfo>) {
    setRows(current => current.map(row => row.id === id ? { ...row, lockedInfo: row.lockedInfo.map(lock => lock.id === lockId ? { ...lock, ...patch } : lock) } : row));
  }

  function removeLockedInfo(id: string, lockId: string) {
    setRows(current => current.map(row => row.id === id ? { ...row, lockedInfo: row.lockedInfo.filter(lock => lock.id !== lockId) } : row));
  }

  function updatePrep(id: string, index: number, field: "prepCourses" | "prepSections", value: string) {
    setRows(current => current.map(row => {
      if (row.id !== id) return row;
      const next = [...row[field]] as [string, string, string, string];
      next[index] = value;
      return { ...row, [field]: next };
    }));
  }

  return <main className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.header}>
        <div><span className={styles.kicker}>CAMPUS SCHEDULING</span><h1>Teacher Course Assignments</h1><p>Assign the required course sections to specific teachers and track each teacher’s load.</p></div>
        <label className={styles.yearPicker}>School year<select value={year} onChange={event => setYear(event.target.value)}>{["2026-27", "2027-28", "2028-29"].map(value => <option key={value}>{value}</option>)}</select></label>
      </header>
      
      <div className={styles.notice}>Course demand and teacher assignments are separate. Build Schedule records how many sections Biology needs; this page records which teacher is assigned to teach those sections. Course suggestions are read from Build Schedule for the same school year.</div>
      <div className={styles.metrics}>
        <div><strong>{rows.length}</strong><span>Teachers listed</span></div>
        <div><strong>{totals.assigned}</strong><span>Sections assigned</span></div>
        <div><strong>{totals.target}</strong><span>Target load total</span></div>
        <div><strong>{totals.remaining}</strong><span>Remaining / open load</span></div>
      </div>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Teacher Course Assignments</h2><p>Up to four prep courses per teacher. Enter the number of sections assigned for each prep.</p></div><div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><button type="button" onClick={() => setRows(current => [...current, newAssignment()])}>＋ Add teacher</button><CsvDataTools filename={"teacher-course-assignments-"+year} headers={csvHeaders} onImport={importRows}/></div></div>
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr><th rowSpan={2}>Department(s)</th><th rowSpan={2}>Teacher Name</th><th colSpan={2}>Prep 1</th><th colSpan={2}>Prep 2</th><th colSpan={2}>Prep 3</th><th colSpan={2}>Prep 4</th><th rowSpan={2}>Total Assigned Sections</th><th rowSpan={2}>Target Load (Roster)</th><th rowSpan={2}>Remaining Open</th><th rowSpan={2}>Locked Constraints</th><th rowSpan={2}></th></tr>
              <tr><th>Course</th><th>Sections</th><th>Course</th><th>Sections</th><th>Course</th><th>Sections</th><th>Course</th><th>Sections</th></tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const assigned = row.prepSections.reduce((n, value) => n + Math.max(0, Number(value) || 0), 0);
                const target = Math.max(0, Number(row.targetLoad) || 0);
                return <tr key={row.id}>
                  <td><input aria-label="Department(s)" value={row.departments} onChange={event => updateRow(row.id, { departments: event.target.value })} placeholder="Science" /></td>
                  <td><input aria-label="Teacher Name" value={row.teacher} onChange={event => updateRow(row.id, { teacher: event.target.value })} placeholder="Jester" /></td>
                  {[0, 1, 2, 3].map(index => <td key={index}><input aria-label={`Prep ${index + 1} course`} list="course-options" value={row.prepCourses[index]} onChange={event => updatePrep(row.id, index, "prepCourses", event.target.value)} placeholder="Biology" /></td>).flatMap((courseCell, index) => [courseCell, <td key={`sections-${index}`}><input aria-label={`Prep ${index + 1} sections`} type="number" min="0" value={row.prepSections[index]} onChange={event => updatePrep(row.id, index, "prepSections", event.target.value)} placeholder="0" /></td>])}
                  <td className={styles.calculated}>{assigned}</td>
                  <td><input aria-label="Target Load (Roster)" type="number" min="0" value={row.targetLoad} onChange={event => updateRow(row.id, { targetLoad: event.target.value })} /></td>
                  <td className={styles.calculated}>{target - assigned}</td>
                  <td className={styles.lockCell}>
                    <div className={styles.lockList}>
                      {row.lockedInfo.map(lock => <div className={styles.lockItem} key={lock.id}>
                        <select aria-label="Restriction type" value={lock.kind} onChange={event => updateLockedInfo(row.id, lock.id, { kind: event.target.value as LockedInfo["kind"] })}>
                          {["Coaching", "PLC", "Conference", "Travel", "Other"].map(kind => <option key={kind}>{kind}</option>)}
                        </select>
                        <select aria-label="Restriction day" value={lock.day} onChange={event => updateLockedInfo(row.id, lock.id, { day: event.target.value as LockedInfo["day"] })}>
                          {["Both", "A Day", "B Day"].map(day => <option key={day}>{day}</option>)}
                        </select>
                        <select aria-label="Locked period" value={lock.period} onChange={event => updateLockedInfo(row.id, lock.id, { period: event.target.value })}>
                          {Array.from({ length: 8 }, (_, index) => `P${index + 1}`).map(period => <option key={period}>{period}</option>)}
                        </select>
                        <input aria-label="Restriction details" value={lock.details} onChange={event => updateLockedInfo(row.id, lock.id, { details: event.target.value })} placeholder="e.g. Head football coach" />
                        <button type="button" className={styles.remove} aria-label="Remove locked constraint" onClick={() => removeLockedInfo(row.id, lock.id)}>×</button>
                      </div>)}
                      <button type="button" className={styles.addLock} onClick={() => addLockedInfo(row.id)}>＋ Add locked constraint</button>
                    </div>
                  </td>
                  <td><button className={styles.remove} type="button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>Remove</button></td>
                </tr>;
              })}
              {!rows.length && <tr><td colSpan={15} className={styles.empty}>No teacher assignments yet. Add a teacher to begin.</td></tr>}
            </tbody>
          </table>
        </div>
        <datalist id="course-options">{courses.map(course => <option key={course} value={course} />)}</datalist>
        {!courses.length && <p className={styles.footnote}>No course suggestions found yet. Add courses in Build Schedule; you can still type course names here.</p>}
        <p className={styles.footnote}>Remaining Open = Target Load − Total Assigned Sections. A negative number means the teacher is assigned above the target load.</p>
      </section>
      <footer className={styles.footer}>SPED TRACKER · TEACHER COURSE ASSIGNMENTS · {year}</footer>
    </div>
  </main>;
}
