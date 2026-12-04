"use client";

import { useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type School={id:string;name:string};
type WindowRow={id:string;school_id:string;school_year:string;title:string;opens_at:string|null;closes_at:string|null;is_open:boolean;allow_parent_review:boolean;elective_choices_allowed:number};
const panel:React.CSSProperties={background:"#fff",border:"1px solid #e2e8f0",borderRadius:15,padding:20,marginBottom:16};
const field:React.CSSProperties={display:"block",width:"100%",padding:10,border:"1px solid #cbd5e1",borderRadius:8,background:"#fff",color:"#0f172a",boxSizing:"border-box",marginTop:5};
const button:React.CSSProperties={padding:"10px 14px",border:0,borderRadius:8,background:"#2563eb",color:"#fff",fontWeight:750,cursor:"pointer"};
export default function CourseSelectionAdminPage(){
 const db=useSupabase() as any,router=useRouter();
 const [ready,setReady]=useState(false),[schools,setSchools]=useState<School[]>([]),[schoolId,setSchoolId]=useState("");
 const [year,setYear]=useState("2027-2028"),[title,setTitle]=useState("Course Selection");
 const [opens,setOpens]=useState(""),[closes,setCloses]=useState(""),[electives,setElectives]=useState(6),[parentReview,setParentReview]=useState(true),[isOpen,setIsOpen]=useState(false);
 const [existing,setExisting]=useState<WindowRow|null>(null),[requests,setRequests]=useState<any[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 useEffect(()=>{(async()=>{const {data:{session}}=await db.auth.getSession();if(!session){router.replace("/login");return;}const {data:admin,error}=await db.rpc("is_admin");if(error||admin!==true){router.replace("/");return;}const {data,error:schoolError}=await db.from("schools").select("id,name").eq("is_active",true).order("name");if(schoolError)throw schoolError;setSchools(data||[]);if(data?.length)setSchoolId(data[0].id);setReady(true);})().catch((e:any)=>setError(e.message));},[db,router]);
 async function loadWindow(){if(!schoolId||!year)return;setError("");const {data,error}=await db.from("course_selection_windows").select("*").eq("school_id",schoolId).eq("school_year",year).maybeSingle();if(error)throw error;setExisting(data||null);if(data){setTitle(data.title);setOpens(data.opens_at?new Date(data.opens_at).toISOString().slice(0,16):"");setCloses(data.closes_at?new Date(data.closes_at).toISOString().slice(0,16):"");setElectives(data.elective_choices_allowed);setParentReview(data.allow_parent_review);setIsOpen(data.is_open);const {data:rows,error:requestError}=await db.from("student_course_requests").select("id,status,submitted_at,students(name,grade_level),student_course_request_items(id,choice_type,preference_rank,course_offerings(course_name,course_code))").eq("window_id",data.id).order("created_at",{ascending:false});if(requestError)throw requestError;setRequests(rows||[]);}else{setRequests([]);setTitle("Course Selection");setOpens("");setCloses("");setElectives(6);setParentReview(true);setIsOpen(false);}}
 useEffect(()=>{if(ready&&schoolId)loadWindow().catch((e:any)=>setError(e.message));},[ready,schoolId,year]);
 async function save(){if(!schoolId||!year||!title.trim())return;setBusy(true);setError("");setNotice("");try{const payload={school_id:schoolId,school_year:year,title:title.trim(),opens_at:opens?new Date(opens).toISOString():null,closes_at:closes?new Date(closes).toISOString():null,elective_choices_allowed:electives,allow_parent_review:parentReview,is_open:isOpen,updated_at:new Date().toISOString()};const {data,error}=await db.from("course_selection_windows").upsert(payload,{onConflict:"school_id,school_year"}).select("*").single();if(error)throw error;setExisting(data);setNotice(isOpen?"Course selection is open. Students can sign in and submit choices.":"Course selection settings saved. The window is closed.");await loadWindow();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 if(!ready)return <main style={{padding:30}}>Checking administrator access…</main>;
 return <main style={{minHeight:"100vh",background:"#f1f5f9",color:"#0f172a",padding:"30px 18px"}}><div style={{maxWidth:1100,margin:"0 auto"}}>
 <header style={{marginBottom:20}}><small style={{fontWeight:850,letterSpacing:2,color:"#6d28d9"}}>ELEVATED · SCHEDULER ADMINISTRATION</small><h1 style={{fontSize:30,margin:"7px 0"}}>Student Course Selection</h1><p style={{color:"#64748b"}}>Open a registration period, set the review window, and monitor student requests before they become scheduling demand.</p></header>
 {error&&<div role="alert" style={{...panel,color:"#991b1b",borderColor:"#fecaca"}}>{error}</div>}{notice&&<div role="status" style={panel}>{notice}</div>}
 <section style={panel}><h2 style={{marginTop:0}}>Registration window settings</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:14}}>
 <label>Campus<select style={field} value={schoolId} onChange={e=>setSchoolId(e.target.value)}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>School year<input style={field} value={year} onChange={e=>setYear(e.target.value)} placeholder="2027-2028"/></label>
 <label>Window title<input style={field} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label>Opens<input type="datetime-local" style={field} value={opens} onChange={e=>setOpens(e.target.value)}/></label>
 <label>Closes<input type="datetime-local" style={field} value={closes} onChange={e=>setCloses(e.target.value)}/></label>
 <label>Elective choices allowed<input type="number" min={1} max={20} style={field} value={electives} onChange={e=>setElectives(Number(e.target.value))}/></label>
 </div>
 <div style={{display:"flex",gap:18,flexWrap:"wrap",marginTop:16}}><label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={parentReview} onChange={e=>setParentReview(e.target.checked)}/> Allow student/parent review before submission</label><label style={{display:"flex",gap:8,alignItems:"center",fontWeight:750}}><input type="checkbox" checked={isOpen} onChange={e=>setIsOpen(e.target.checked)}/> Open course selection for students</label></div>
 <div style={{display:"flex",gap:10,alignItems:"center",marginTop:18}}><button style={button} disabled={busy||!schoolId} onClick={save}>{busy?"Saving…":"Save window settings"}</button><span style={{color:"#64748b",fontSize:13}}>{existing?"Existing registration window":"New registration window"}</span></div>
 </section>
 <section style={panel}><h2 style={{marginTop:0}}>Student requests</h2><p style={{color:"#64748b",fontSize:14}}>Submitted requests can be reviewed by counselors and schedulers. Student selections remain separate from official schedules until approved and scheduled.</p>
 {!existing?<p style={{color:"#64748b"}}>Save a registration window to begin collecting student requests.</p>:!requests.length?<p style={{color:"#64748b"}}>No student requests have been started for this period.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["Student","Grade","Status","Selections","Submitted"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid #e2e8f0"}}>{x}</th>)}</tr></thead><tbody>{requests.map(r=><tr key={r.id} style={{borderBottom:"1px solid #e2e8f0"}}><td style={{padding:9}}>{r.students?.name||"Student"}</td><td>{r.students?.grade_level||"—"}</td><td>{r.status}</td><td>{(r.student_course_request_items||[]).map((i:any)=>i.course_offerings?.course_name||"Course").join(", ")||"—"}</td><td>{r.submitted_at?new Date(r.submitted_at).toLocaleString():"Not submitted"}</td></tr>)}</tbody></table></div>}
 </section>
 <section style={{...panel,background:"#f8fafc"}}><b>Before opening registration</b><ol style={{color:"#475569",lineHeight:1.8}}><li>Load current students and their verified school Google email addresses in Student Management.</li><li>Import course history/transcripts for accurate recommendations.</li><li>Publish course offerings for the selected school year and campus.</li><li>Open this window. Students will see only offerings at their campus for their next grade.</li></ol></section>
 </div></main>;
}
