"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./master-roster.module.css";
import CsvDataTools from "../components/CsvDataTools";

type Teacher = {
  id: string; teacherName: string; primaryDept: string; room: string; campus: string;
  sportsCoached: string; lunchWave: string; offPeriods: string; targetSections: string;
  offLabels: string; advisory: string; lockedPeriodCourse: string; certifiedDepts: string; status: string;
};
const KEY = "spedtracker-master-roster";
const YEARS = ["2026-27", "2027-28", "2028-29"];
const FIELDS: {key:keyof Omit<Teacher,"id">; label:string; placeholder?:string; width?:number}[] = [
 {key:"teacherName",label:"Teacher Name",placeholder:"Last, First",width:175},
 {key:"primaryDept",label:"Primary Dept",placeholder:"English",width:125},
 {key:"room",label:"Room #",placeholder:"3635",width:85},
 {key:"campus",label:"Campus / NGC",placeholder:"WHS / NGC",width:120},
 {key:"sportsCoached",label:"Sports Coached",placeholder:"Football, Golf, None",width:140},
 {key:"lunchWave",label:"Lunch Wave",placeholder:"B Lunch (12:10-12:40)",width:170},
 {key:"offPeriods",label:"Off Periods (1 or 2)",placeholder:"2",width:110},
 {key:"targetSections",label:"Target Teaching Sections",placeholder:"6",width:125},
 {key:"offLabels",label:"Off-Period Labels",placeholder:"CONF, PLC",width:140},
 {key:"advisory",label:"Advisory Assignment",placeholder:"Advisory Class",width:145},
 {key:"lockedPeriodCourse",label:"Locked Period / Course",placeholder:"P1: Athletics; P8: Athletics",width:190},
 {key:"certifiedDepts",label:"All Certified Depts",placeholder:"English",width:150},
 {key:"status",label:"Status",placeholder:"Active",width:90},
];
function blank():Teacher{return {id:"staff-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),teacherName:"",primaryDept:"",room:"",campus:"WHS",sportsCoached:"None",lunchWave:"",offPeriods:"2",targetSections:"6",offLabels:"",advisory:"",lockedPeriodCourse:"",certifiedDepts:"",status:"Active"};}
export default function MasterRosterPage(){
 const [year,setYear]=useState("2026-27"),[rows,setRows]=useState<Teacher[]>([]),[ready,setReady]=useState(false),[search,setSearch]=useState(""),[deptFilter,setDeptFilter]=useState("all");
 useEffect(()=>{try{const raw=localStorage.getItem(KEY+"-"+year);setRows(raw?JSON.parse(raw):[]);}catch{setRows([]);}setReady(true);},[year]);
 useEffect(()=>{if(ready)localStorage.setItem(KEY+"-"+year,JSON.stringify(rows));},[rows,ready,year]);
 const departments=useMemo(()=>Array.from(new Set(rows.map(r=>r.primaryDept.trim()).filter(Boolean))).sort(),[rows]);
 const visible=useMemo(()=>rows.filter(r=>(deptFilter==="all"||r.primaryDept===deptFilter)&&(!search.trim()||[r.teacherName,r.primaryDept,r.room,r.campus,r.certifiedDepts].join(" ").toLowerCase().includes(search.trim().toLowerCase()))),[rows,deptFilter,search]);
 const summary=useMemo(()=>departments.map(department=>{const staff=rows.filter(r=>r.status.toLowerCase()==="active"&&r.primaryDept===department);return {department,staff:staff.length,sections:staff.reduce((n,r)=>n+(Number(r.targetSections)||0),0),advisory:staff.filter(r=>r.advisory.trim()&&r.advisory.toLowerCase()!=="none").length,multi:staff.filter(r=>/ngc|whs\s*&\s*ngc/i.test(r.campus)).length};}),[rows,departments]);
 function update(id:string,key:keyof Omit<Teacher,"id">,value:string){setRows(current=>current.map(r=>r.id===id?{...r,[key]:value}:r));}
 function exportCsv(){const quote=(v:string)=>'"'+v.replace(/"/g,'""')+'"';const csv=[FIELDS.map(f=>quote(f.label)).join(","),...rows.map(r=>FIELDS.map(f=>quote(r[f.key])).join(","))].join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="master-roster-"+year+".csv";a.click();URL.revokeObjectURL(url);}
 function importCsv(event:React.ChangeEvent<HTMLInputElement>){const file=event.target.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{const lines=String(reader.result||"").split(/\r?\n/).filter(Boolean);if(lines.length<2)return;const parse=(line:string)=>{const out:string[]=[];let value="",quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&line[i+1]==='"'&&quoted){value+='"';i++;}else if(c==='"')quoted=!quoted;else if(c===","&&!quoted){out.push(value);value="";}else value+=c;}out.push(value);return out;};const headers=parse(lines[0]).map(v=>v.trim().toLowerCase());const imported=lines.slice(1).map(line=>{const values=parse(line);const r=blank();FIELDS.forEach(f=>{const index=headers.indexOf(f.label.toLowerCase());if(index>=0)r[f.key]=values[index]||"";});return r;}).filter(r=>r.teacherName.trim());setRows(imported);};reader.readAsText(file);event.target.value="";}
 return <main className={styles.page}><div className={styles.shell}>
 <header className={styles.header}><div><span className={styles.kicker}>CAMPUS SCHEDULING · SOURCE ROSTER</span><h1>Master Roster and Class Load</h1><p>Maintain the teacher roster, target teaching load, campus details, and scheduling constraints in one place.</p></div><label className={styles.year}>School year<select value={year} onChange={e=>setYear(e.target.value)}>{YEARS.map(y=><option key={y}>{y}</option>)}</select></label></header>
 <nav className={styles.tabs}><a href="/master-schedule">Master Schedule</a><a href="/teacher-assignments">Teacher Course Assignments</a><a href="/master-grid">Master Grid</a><span>Master Roster and Class Load</span></nav>
 <div className={styles.note}><b>Roster is the teacher record.</b> Target Teaching Sections is the expected teaching load. Off Periods is the number of off periods; Off-Period Labels describes their purpose. Locked Period / Course records exact non-negotiable placements (for example, Golf only in P8). A coaching assignment does not automatically lock both P1 and P8.</div>
 <section className={styles.metrics}><div><strong>{rows.length}</strong><span>Total teachers</span></div><div><strong>{rows.filter(r=>r.status.toLowerCase()==="active").length}</strong><span>Active staff</span></div><div><strong>{rows.filter(r=>r.status.toLowerCase()==="active").reduce((n,r)=>n+(Number(r.targetSections)||0),0)}</strong><span>Target teaching sections</span></div><div><strong>{rows.filter(r=>r.status.toLowerCase()==="active"&&r.advisory.trim()&&r.advisory.toLowerCase()!=="none").length}</strong><span>Advisory assignments</span></div></section>
 <section className={styles.panel}><div className={styles.panelHead}><div><h2>Teacher Roster</h2><p>Enter one row per teacher. Use exact period details for locked assignments.</p></div><div className={styles.actions}><button onClick={()=>setRows(v=>[...v,blank()])}>＋ Add teacher</button><button className={styles.secondary} onClick={exportCsv}>Export CSV</button><CsvDataTools filename={"master-roster-"+year} headers={FIELDS.map(f=>f.label)} onImport={(records,mode)=>{const imported=records.map(record=>{const row=blank();FIELDS.forEach(f=>{row[f.key]=record[f.label]??row[f.key];});return row;}).filter(row=>row.teacherName.trim());setRows(current=>mode==="append"?[...current,...imported]:imported);}}/></div></div>
 <div className={styles.filters}><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search teacher, department, room, campus…" /><select value={deptFilter} onChange={e=>setDeptFilter(e.target.value)}><option value="all">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select><span>{visible.length} of {rows.length} teachers</span></div>
 <div className={styles.tableWrap}><table><thead><tr>{FIELDS.map(f=><th key={f.key} style={{minWidth:f.width}}>{f.label}</th>)}<th>Remove</th></tr></thead><tbody>{visible.map(r=><tr key={r.id}>{FIELDS.map(f=><td key={f.key}><input aria-label={f.label+" for "+r.teacherName} value={r[f.key]} placeholder={f.placeholder} onChange={e=>update(r.id,f.key,e.target.value)} /></td>)}<td><button className={styles.remove} onClick={()=>setRows(v=>v.filter(x=>x.id!==r.id))}>Remove</button></td></tr>)}{!visible.length&&<tr><td colSpan={14} className={styles.empty}>No teachers match this view. Add a teacher or change the filter.</td></tr>}</tbody></table></div>
 <p className={styles.help}>Changes save in this browser for the selected school year. CSV import replaces the current roster for that year; export a backup before importing.</p></section>
 <section className={styles.panel}><div className={styles.panelHead}><div><h2>Department Class Load Summary</h2><p>Calculated from active teachers in the roster.</p></div></div><div className={styles.summaryWrap}><table className={styles.summary}><thead><tr><th>Department</th><th>Active Staff</th><th>Teaching Sections</th><th>Advisory Classes</th><th>Multi-Campus (NGC)</th></tr></thead><tbody>{summary.map(s=><tr key={s.department}><td>{s.department}</td><td>{s.staff}</td><td>{s.sections}</td><td>{s.advisory}</td><td>{s.multi}</td></tr>)}{!summary.length&&<tr><td colSpan={5} className={styles.empty}>Department totals will appear when teachers are entered.</td></tr>}</tbody></table></div></section>
 <footer className={styles.footer}>SPED TRACKER · MASTER ROSTER AND CLASS LOAD · {year}</footer></div></main>;
}
