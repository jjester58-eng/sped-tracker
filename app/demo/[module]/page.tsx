"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";

type Row = { id: string; cells: string[] };
const modules: Record<string, { title: string; eyebrow: string; description: string; headers: string[]; rows: Row[] }> = {
  "student-data-entry": { title: "Student Data Entry", eyebrow: "STUDENT SUPPORT", description: "Sample weekly observations and goal progress entries. Add a note to demonstrate the teacher workflow.", headers: ["Student", "Course", "Goal / Focus", "Progress note", "Accommodations used", "Date"], rows: [
    {id:"p1",cells:["Jordan Ellis · Grade 11","English II","Reading comprehension","Identified the main idea and cited 2 supporting details.","Extra time (1.5x); small-group testing","12/02/2026"]},
    {id:"p2",cells:["Cameron Reed · Grade 9","English I","Written expression","Completed a paragraph using a graphic organizer.","Extra time (1.5x); preferential seating","12/02/2026"]},
    {id:"p3",cells:["Avery Bennett · Grade 10","Biology","Vocabulary","Correctly used 8 of 10 unit vocabulary terms.","Chunked directions","12/01/2026"]},
  ]},
  "student-scheduler": { title: "Student Scheduler", eyebrow: "STUDENT SUPPORT", description: "Search a fictional student and review their daily schedule. This view is read-only.", headers: ["Period", "Course", "Teacher", "Room", "Campus"], rows: [
    {id:"s1",cells:["1","English II","Dana Mitchell","B214","WHS"]},{id:"s2",cells:["2","Algebra II","Harper Nguyen","C108","WHS"]},{id:"s3",cells:["3","Biology","Harper Nguyen","D302","WHS"]},{id:"s4",cells:["4","U.S. History","Morgan Lee","A116","WHS"]},{id:"s5",cells:["5","Computer Science","Alex Rivera","LAB1","WHS"]},
  ]},
  "master-schedule": { title: "Master Schedule", eyebrow: "SCHEDULING", description: "Sample course demand, section targets, A/B day slots, and staffing requirements.", headers: ["Section", "Course / Role", "A Day", "B Day", "Requests", "Target", "Sections", "Campus"], rows: [
    {id:"m1",cells:["ENG2-01","English II","P2","P2","48","24","2","WHS"]},{id:"m2",cells:["ALG2-01","Algebra II","P3","P3","52","26","2","WHS"]},{id:"m3",cells:["BIO-01","Biology","P4","P4","46","23","2","WHS"]},{id:"m4",cells:["HIST-01","U.S. History","P5","P5","50","25","2","WHS"]},{id:"m5",cells:["ENG1-01","English I","P1","P1","44","22","2","NGC"]},{id:"m6",cells:["SCI-01","Chemistry","P7","P7","42","21","2","NGC"]},
  ]},
  "master-grid": { title: "Master Grid · With Teachers", eyebrow: "SCHEDULING", description: "Sample teacher assignments across periods. Coaching and conference periods are visible as constraints.", headers: ["Teacher", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"], rows: [
    {id:"g1",cells:["Dana Mitchell","English III","English II","Conference","English II","U.S. History","","",""]},{id:"g2",cells:["Harper Nguyen","Biology","Algebra II","Algebra II","Biology","","Chemistry","",""]},{id:"g3",cells:["Morgan Lee","Football","U.S. History","Conference","World History","U.S. History","","","Football"]},
  ]},
  "master-grid-no-teachers": { title: "Master Grid · No Teachers", eyebrow: "SCHEDULING", description: "Course-section planning before teacher assignments are finalized.", headers: ["Campus", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"], rows: [
    {id:"ng1",cells:["WHS","English III","English II","Algebra II","Biology","U.S. History","Geometry","Chemistry","World History"]},{id:"ng2",cells:["NGC","English I","Algebra I","Biology","World Geography","English I","Geometry","Chemistry","U.S. History"]},
  ]},
  "master-staff-roster": { title: "Master Staff Roster", eyebrow: "STAFF & PLANNING", description: "Sample staff directory with department, room, campus assignment, and coaching information.", headers: ["Staff member", "Department", "Room", "Campus", "Coaching / Assignment"], rows: [
    {id:"r1",cells:["Dana Mitchell","ELA","B214","WHS","—"]},{id:"r2",cells:["Harper Nguyen","Math / Science","C108","WHS","—"]},{id:"r3",cells:["Morgan Lee","Social Studies","A116","WHS","Football · P1/P8"]},{id:"r4",cells:["Elena Vasquez","ELA / Case Manager","N112","NGC","—"]},{id:"r5",cells:["Daniel Carter","Math / Science","N205","NGC","—"]},
  ]},
  "master-roster": { title: "Master Roster & Class Load", eyebrow: "STAFF & PLANNING", description: "Teacher teaching loads and non-teaching assignments for scheduling review.", headers: ["Teacher", "Teaching sections", "Conference", "PLC", "Coaching", "FTE"], rows: [
    {id:"l1",cells:["Dana Mitchell","5","P3","P7","—","1.0"]},{id:"l2",cells:["Harper Nguyen","5","P5","P8","—","1.0"]},{id:"l3",cells:["Morgan Lee","4","P3","P6","Football P1/P8","1.0"]},{id:"l4",cells:["Elena Vasquez","5","P6","P8","—","1.0"]},
  ]},
  "teacher-assignments": { title: "Teacher Course Assignment", eyebrow: "STAFF & PLANNING", description: "Example course-to-teacher assignments with sections, periods, and rooms.", headers: ["Teacher", "Course", "Section", "Period", "Room", "Campus"], rows: [
    {id:"a1",cells:["Dana Mitchell","English II","ENG2-01","P2","B214","WHS"]},{id:"a2",cells:["Harper Nguyen","Algebra II","ALG2-01","P3","C108","WHS"]},{id:"a3",cells:["Harper Nguyen","Biology","BIO-01","P4","D302","WHS"]},{id:"a4",cells:["Elena Vasquez","English I","ENG1-01","P1","N112","NGC"]},
  ]},
  "course-offering": { title: "Course Offering", eyebrow: "COURSE PLANNING", description: "Core course catalog examples available for student requests and master scheduling.", headers: ["Course", "Subject", "Grades", "Credits", "Campus", "Sections planned"], rows: [
    {id:"c1",cells:["Algebra I","Math","9–10","1.0","NGC / WHS","4"]},{id:"c2",cells:["Geometry","Math","9–11","1.0","NGC / WHS","4"]},{id:"c3",cells:["Biology","Science","9–10","1.0","NGC / WHS","4"]},{id:"c4",cells:["Chemistry","Science","10–12","1.0","WHS","2"]},{id:"c5",cells:["English I–III","ELA","9–11","1.0","NGC / WHS","6"]},{id:"c6",cells:["U.S. History","History","11","1.0","WHS","2"]},
  ]},
  "class-count": { title: "Class Count", eyebrow: "COURSE PLANNING", description: "Sample course requests, target class sizes, and section calculations.", headers: ["Course", "Campus", "Requests", "Target size", "Sections needed", "Inclusion count"], rows: [
    {id:"cc1",cells:["English I","NGC","44","22","2","6"]},{id:"cc2",cells:["Algebra I","NGC","48","24","2","5"]},{id:"cc3",cells:["Biology","WHS","46","23","2","7"]},{id:"cc4",cells:["English II","WHS","48","24","2","8"]},{id:"cc5",cells:["U.S. History","WHS","50","25","2","6"]},
  ]},
  "inclusion-support": { title: "Inclusion Support", eyebrow: "STUDENT SUPPORT", description: "Example inclusion support assignments, showing where special education staff support students in general education classes.", headers: ["Support teacher", "Course", "Period", "Room", "Campus", "Students supported"], rows: [
    {id:"i1",cells:["Jamie Patel","Biology","P3","D302","WHS","3"]},{id:"i2",cells:["Jamie Patel","English II","P2","B214","WHS","4"]},{id:"i3",cells:["Elena Vasquez","English I","P1","N112","NGC","3"]},{id:"i4",cells:["Daniel Carter","Algebra I","P2","N205","NGC","2"]},
  ]},
  "case-manager": { title: "Case Manager", eyebrow: "STUDENT SUPPORT", description: "Review assigned students, IEP goals, accommodations, and weekly progress. All information below is fictional demo data.", headers: ["Student", "Grade / Campus", "IEP focus", "Accommodations", "Latest progress", "Status"], rows: [
    {id:"cm1",cells:["Jordan Ellis","11 · WHS","Reading comprehension","Extra time (1.5x); small-group testing","4/5 reading responses included text evidence.","Review needed"]},
    {id:"cm2",cells:["Riley Carter","10 · WHS","Math problem-solving","Extended time for assignments","Solved 8/10 multi-step problems independently.","On track"]},
    {id:"cm3",cells:["Cameron Reed","9 · NGC","Written expression","Extra time (1.5x); preferential seating","Completed a 5-sentence paragraph with organizer.","Review needed"]},
    {id:"cm4",cells:["Hayden Flores","9 · NGC","Reading fluency","Checks for understanding","Read 112 correct words per minute.","On track"]},
  ]},
  admin: { title: "School Administration", eyebrow: "ADMINISTRATION", description: "Sample school setup, staff access, campus settings, and module visibility. Demo only; no permissions are changed.", headers: ["Setting", "Sample value", "Status"], rows: [
    {id:"ad1",cells:["District","Weatherford ISD (sample)","Demo configuration"]},{id:"ad2",cells:["Campuses","WHS · NGC","2 active"]},{id:"ad3",cells:["Admin access","District demo administrators","Preview only"]},{id:"ad4",cells:["Master Schedule","Published for preview","Visible"]},{id:"ad5",cells:["Case Manager module","Enabled","Visible"]},
  ]},
};

export default function DemoModulePage() {
  const params = useParams<{ module: string }>();
  const moduleKey = Array.isArray(params.module) ? params.module[0] : params.module;
  const config = modules[moduleKey] || modules["case-manager"];
  const [search, setSearch] = useState("");
  const [selectedManager, setSelectedManager] = useState("Dana Mitchell");
  const [selectedStudent, setSelectedStudent] = useState("Jordan Ellis");
  const [note, setNote] = useState("");
  const [addedNotes, setAddedNotes] = useState<string[]>([]);
  const filtered = useMemo(() => config.rows.filter(row => row.cells.join(" ").toLowerCase().includes(search.toLowerCase())), [config, search]);
  const isCaseManager = moduleKey === "case-manager";
  const caseManagerRows = selectedManager === "Dana Mitchell" ? config.rows.slice(0,2) : selectedManager === "Elena Vasquez" ? config.rows.slice(2) : config.rows;
  const rows = isCaseManager ? caseManagerRows : filtered;
  return <main className="demo-module-page" style={{minHeight:"100vh",background:"#edf0eb",color:"#343a38",padding:"28px 20px 64px"}}>
    <div style={{maxWidth:1240,margin:"0 auto"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap",marginBottom:22}}>
        <div><div style={{fontSize:11,fontWeight:800,letterSpacing:2,color:"#64748b"}}>✦ ELEVATED · INTERACTIVE DEMO · {config.eyebrow}</div><h1 style={{fontSize:34,margin:"8px 0"}}>{config.title}</h1><p style={{margin:0,color:"#64748b"}}>{config.description}</p></div>
        <Link href="/demo" style={{background:"#eee8f4",color:"#5b4381",padding:"11px 16px",borderRadius:10,textDecoration:"none",fontWeight:700}}>← Demo home</Link>
      </div>
      <div style={{background:"#fff7e6",border:"1px solid #f1d9a8",padding:14,borderRadius:12,marginBottom:20,fontSize:13}}><strong>DEMO DATA ONLY.</strong> These sample records are local presentation content. This page does not connect to Supabase and does not change live district data.</div>
      {isCaseManager && <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginBottom:20}}>
        <div style={{background:"white",padding:16,borderRadius:12,border:"1px solid #e3e8ef"}}><small style={{color:"#64748b"}}>CASE MANAGER</small><select value={selectedManager} onChange={e=>setSelectedManager(e.target.value)} style={{display:"block",width:"100%",marginTop:8,padding:10,border:"1px solid #d6dce5",borderRadius:8}}><option>Dana Mitchell</option><option>Elena Vasquez</option><option>All case managers</option></select></div>
        <div style={{background:"white",padding:16,borderRadius:12,border:"1px solid #e3e8ef"}}><small style={{color:"#64748b"}}>ASSIGNED STUDENTS</small><h2 style={{margin:"8px 0 0"}}>{caseManagerRows.length}</h2></div>
        <div style={{background:"white",padding:16,borderRadius:12,border:"1px solid #e3e8ef"}}><small style={{color:"#64748b"}}>EXTRA TIME ACCOMMODATIONS</small><h2 style={{margin:"8px 0 0"}}>2</h2></div>
        <div style={{background:"white",padding:16,borderRadius:12,border:"1px solid #e3e8ef"}}><small style={{color:"#64748b"}}>NEEDS REVIEW</small><h2 style={{margin:"8px 0 0"}}>{caseManagerRows.filter(r=>r.cells[5]==="Review needed").length}</h2></div>
      </section>}
      <section style={{background:"white",border:"1px solid #e3e8ef",borderRadius:14,padding:18,marginBottom:18}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:14}}><div><h2 style={{margin:"0 0 4px",fontSize:20}}>{isCaseManager ? "My student caseload" : "Sample records"}</h2><small style={{color:"#64748b"}}>{rows.length} records shown · fictional data</small></div>{!isCaseManager && <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search sample records…" style={{padding:10,border:"1px solid #d6dce5",borderRadius:8,minWidth:230}}/>}</div>
        <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:760}}><thead><tr>{config.headers.map(h=><th key={h} style={{textAlign:"left",padding:"11px 9px",background:"#f7f8fb",color:"#526078",borderBottom:"1px solid #e3e8ef"}}>{h}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}>{row.cells.map((cell,i)=><td key={i} style={{padding:"13px 9px",borderBottom:"1px solid #edf0f4",verticalAlign:"top"}}>{cell}</td>)}</tr>)}</tbody></table></div>
      </section>
      {isCaseManager && <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))",gap:16}}>
        <div style={{background:"white",border:"1px solid #e3e8ef",borderRadius:14,padding:18}}><h2 style={{fontSize:19,marginTop:0}}>Student IEP snapshot</h2><label style={{fontSize:13,color:"#526078"}}>Select student<select value={selectedStudent} onChange={e=>setSelectedStudent(e.target.value)} style={{display:"block",width:"100%",padding:10,marginTop:6,border:"1px solid #d6dce5",borderRadius:8}}><option>Jordan Ellis</option><option>Riley Carter</option><option>Cameron Reed</option><option>Hayden Flores</option></select></label><div style={{marginTop:14,padding:12,background:"#f7f8fb",borderRadius:10}}><strong>{selectedStudent}</strong><p style={{margin:"8px 0 4px",fontSize:13}}>Annual goal: improve performance in the identified academic area with measured progress toward the IEP target.</p><p style={{margin:0,fontSize:13,color:"#64748b"}}>Accommodations: {selectedStudent==="Jordan Ellis"||selectedStudent==="Cameron Reed" ? "Extra time (1.5x), with additional classroom support." : "Individualized classroom supports as documented in the IEP."}</p></div></div>
        <div style={{background:"white",border:"1px solid #e3e8ef",borderRadius:14,padding:18}}><h2 style={{fontSize:19,marginTop:0}}>Add a weekly progress note</h2><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Enter a sample progress update…" rows={4} style={{width:"100%",padding:10,border:"1px solid #d6dce5",borderRadius:8,resize:"vertical"}}/><button onClick={()=>{if(note.trim()){setAddedNotes(prev=>[note.trim(),...prev]);setNote("");}}} style={{marginTop:10,background:"#334b77",color:"white",border:0,borderRadius:8,padding:"10px 14px",fontWeight:700,cursor:"pointer"}}>Save demo progress note</button>{addedNotes.length>0&&<div style={{marginTop:12}}><strong style={{fontSize:13}}>New demo notes</strong>{addedNotes.map((n,i)=><p key={i} style={{fontSize:13,padding:10,background:"#f7f8fb",borderRadius:8}}>{n}</p>)}</div>}<small style={{display:"block",marginTop:8,color:"#64748b"}}>Saved in this page session only. No database write.</small></div>
      </section>}
      <footer style={{marginTop:28,color:"#718096",fontSize:12}}>ElevatEd · Interactive Demo · Fictional sample records · No Supabase connection</footer>
    </div>
  </main>;
}
