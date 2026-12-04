"use client";

import { useCallback,useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type School={id:string;name:string};
type Profile={user_id:string;email:string;display_name:string|null};
type Person={id:string;name:string;email:string|null;user_id:string|null;is_active:boolean};
type Student={id:string;name:string;grade_level:string|null;case_manager_id:string|null};
type CaseManager={id:string;name:string};
type Assignment={id:string;data_entry_person_id:string|null;student_id:string|null;case_manager_id:string|null;is_active:boolean};
const panel:React.CSSProperties={background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:18,marginBottom:16};
const field:React.CSSProperties={width:"100%",padding:10,border:"1px solid #cbd5e1",borderRadius:8,marginTop:5,background:"#fff",color:"#0f172a",boxSizing:"border-box"};
const action:React.CSSProperties={padding:"10px 14px",border:0,borderRadius:8,background:"#2563eb",color:"#fff",fontWeight:750,cursor:"pointer"};
export default function StaffAssignmentsPage(){
 const db=useSupabase() as any,router=useRouter();
 const [ready,setReady]=useState(false),[schools,setSchools]=useState<School[]>([]),[profiles,setProfiles]=useState<Profile[]>([]);
 const [schoolId,setSchoolId]=useState(""),[people,setPeople]=useState<Person[]>([]),[students,setStudents]=useState<Student[]>([]),[caseManagers,setCaseManagers]=useState<CaseManager[]>([]),[assignments,setAssignments]=useState<Assignment[]>([]);
 const [profileUserId,setProfileUserId]=useState(""),[personId,setPersonId]=useState(""),[scope,setScope]=useState("student"),[targetId,setTargetId]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const loadSchool=useCallback(async()=>{
  if(!schoolId)return;
  const [p,s,c,a]=await Promise.all([
   db.from("data_entry_people").select("id,name,email,user_id,is_active").eq("school_id",schoolId).eq("is_active",true).order("name"),
   db.from("students").select("id,name,grade_level,case_manager_id").eq("school_id",schoolId).eq("is_active",true).order("name"),
   db.from("case_managers").select("id,name").eq("school_id",schoolId).eq("is_active",true).order("name"),
   db.from("data_entry_assignments").select("id,data_entry_person_id,student_id,case_manager_id,is_active").eq("school_id",schoolId).eq("is_active",true)
  ]);
  for(const result of [p,s,c,a])if(result.error)throw result.error;
  setPeople(p.data||[]);setStudents(s.data||[]);setCaseManagers(c.data||[]);setAssignments(a.data||[]);
 },[db,schoolId]);
 useEffect(()=>{(async()=>{const {data:{session}}=await db.auth.getSession();if(!session){router.replace("/login");return;}const {data:admin,error:adminError}=await db.rpc("is_platform_admin");if(adminError||admin!==true){router.replace("/");return;}const [s,p]=await Promise.all([db.from("schools").select("id,name").eq("is_active",true).order("name"),db.from("user_profiles").select("user_id,email,display_name").order("email")]);if(s.error)throw s.error;if(p.error)throw p.error;setSchools(s.data||[]);setProfiles(p.data||[]);if(s.data?.length)setSchoolId(s.data[0].id);setReady(true);})().catch((e:any)=>setError(e.message));},[db,router]);
 useEffect(()=>{if(ready&&schoolId)loadSchool().catch((e:any)=>setError(e.message));},[ready,schoolId,loadSchool]);
 const selectedProfile=profiles.find(p=>p.user_id===profileUserId);
 async function linkStaff(){
  if(!schoolId||!selectedProfile)return;setBusy(true);setError("");setNotice("");
  try{
   const {data:membership,error:membershipError}=await db.from("user_memberships").select("role,enabled_modules").eq("user_id",profileUserId).eq("school_id",schoolId).eq("is_active",true).maybeSingle();
   if(membershipError)throw membershipError;
   if(!membership||!["teacher","paraprofessional","data_entry"].includes(membership.role)||!((membership.enabled_modules||[]).includes("student_data")||(membership.enabled_modules||[]).includes("*")))throw new Error("First assign this account a Teacher, Paraprofessional, or Data Entry role with Student Data Entry permission in Platform Administration.");
   const existing=people.find(p=>p.user_id===profileUserId);
   if(existing){setNotice("This account is already linked to a data-entry staff record at this campus.");return;}
   const {error}=await db.from("data_entry_people").insert({school_id:schoolId,name:selectedProfile.display_name||selectedProfile.email.split("@")[0],email:selectedProfile.email.toLowerCase(),user_id:profileUserId,is_active:true});
   if(error)throw error;
   setProfileUserId("");setNotice("Staff account linked. Now assign the student or case-manager caseload this person may enter progress for.");await loadSchool();
  }catch(e:any){setError(e.message||"Unable to link staff account.");}finally{setBusy(false);}
 }
 async function addAssignment(){
  if(!schoolId||!personId||!targetId)return;setBusy(true);setError("");setNotice("");
  try{
   const person=people.find(p=>p.id===personId);if(!person)throw new Error("Choose a linked staff record.");
   const payload={school_id:schoolId,data_entry_person_id:person.id,student_id:scope==="student"?targetId:null,case_manager_id:scope==="case_manager"?targetId:null,is_active:true};
   const {error}=await db.from("data_entry_assignments").insert(payload);if(error)throw error;
   setTargetId("");setNotice("Student data-entry assignment saved.");await loadSchool();
  }catch(e:any){setError(e.message||"Unable to save assignment.");}finally{setBusy(false);}
 }
 async function removeAssignment(id:string){setBusy(true);setError("");try{const {error}=await db.from("data_entry_assignments").update({is_active:false}).eq("id",id);if(error)throw error;await loadSchool();setNotice("Assignment deactivated.");}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 if(!ready)return <main style={{padding:30}}>Checking platform administrator access…</main>;
 return <main style={{minHeight:"100vh",background:"#f1f5f9",color:"#0f172a",padding:"30px 18px"}}><div style={{maxWidth:1100,margin:"0 auto"}}>
  <header style={{marginBottom:20}}><small style={{color:"#6d28d9",fontWeight:850,letterSpacing:2}}>ELEVATED · STAFF PERMISSIONS</small><h1 style={{fontSize:30,margin:"7px 0"}}>Staff Account & Student Assignments</h1><p style={{color:"#64748b",lineHeight:1.6}}>Link authenticated staff accounts to campus staff records, then limit progress entry to specifically assigned students or case-manager caseloads.</p></header>
  {error&&<div role="alert" style={{...panel,color:"#991b1b",borderColor:"#fecaca"}}>{error}</div>}{notice&&<div role="status" style={panel}>{notice}</div>}
  <section style={panel}><label>Campus<select style={field} value={schoolId} onChange={e=>{setSchoolId(e.target.value);setProfileUserId("");setPersonId("");setTargetId("");}}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></section>
  <section style={panel}><h2 style={{marginTop:0}}>1. Link a registered staff account</h2><p style={{color:"#64748b"}}>The staff account must already have a Teacher, Paraprofessional, or Data Entry role and Student Data Entry module permission.</p><div style={{display:"grid",gridTemplateColumns:"minmax(220px,1fr) auto",gap:12,alignItems:"end"}}><label>Registered user<select style={field} value={profileUserId} onChange={e=>setProfileUserId(e.target.value)}><option value="">Choose staff account</option>{profiles.map(p=><option key={p.user_id} value={p.user_id}>{p.display_name||p.email} — {p.email}</option>)}</select></label><button style={action} disabled={busy||!profileUserId} onClick={linkStaff}>{busy?"Saving…":"Link staff account"}</button></div>
   <div style={{marginTop:14}}><b>Linked staff at {schools.find(s=>s.id===schoolId)?.name||"campus"}</b>{people.length?<ul style={{lineHeight:1.9,color:"#475569"}}>{people.map(p=><li key={p.id}>{p.name} · {p.email||"No email"} · {p.user_id?"Google/login linked":"Not linked"}</li>)}</ul>:<p style={{color:"#64748b"}}>No data-entry staff records are linked yet.</p>}</div>
  </section>
  <section style={panel}><h2 style={{marginTop:0}}>2. Assign student access</h2><p style={{color:"#64748b"}}>A linked Teacher or Paraprofessional can enter progress only for the students or case-manager caseloads assigned below.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,alignItems:"end"}}>
   <label>Staff member<select style={field} value={personId} onChange={e=>setPersonId(e.target.value)}><option value="">Choose linked staff</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label>Assignment type<select style={field} value={scope} onChange={e=>{setScope(e.target.value);setTargetId("");}}><option value="student">Specific student</option><option value="case_manager">All students for a case manager</option></select></label>
   <label>{scope==="student"?"Student":"Case manager"}<select style={field} value={targetId} onChange={e=>setTargetId(e.target.value)}><option value="">Choose {scope==="student"?"student":"case manager"}</option>{(scope==="student"?students:caseManagers).map((item:any)=><option key={item.id} value={item.id}>{item.name}{scope==="student"&&item.grade_level?" · Grade "+item.grade_level:""}</option>)}</select></label>
   <button style={action} disabled={busy||!personId||!targetId} onClick={addAssignment}>Save assignment</button>
  </div>
  <div style={{marginTop:18,overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["Staff","Access scope","Assigned student(s)",""].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid #e2e8f0"}}>{x}</th>)}</tr></thead><tbody>{assignments.map(a=>{const person=people.find(p=>p.id===a.data_entry_person_id);const cm=caseManagers.find(x=>x.id===a.case_manager_id);const student=students.find(x=>x.id===a.student_id);return <tr key={a.id} style={{borderBottom:"1px solid #e2e8f0"}}><td style={{padding:9}}>{person?.name||"Staff record"}</td><td>{cm?"Case-manager caseload": "Individual student"}</td><td>{cm?.name||student?.name||"—"}</td><td><button disabled={busy} onClick={()=>removeAssignment(a.id)} style={{...action,background:"#475569"}}>Remove</button></td></tr>;})}</tbody></table>{!assignments.length&&<p style={{color:"#64748b"}}>No student data-entry assignments at this campus.</p>}</div>
  </section>
 </div></main>;
}
