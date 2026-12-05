"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";
import CoursePlanningAssistant from "./CoursePlanningAssistant";

type Student = { id:string; school_id:string; name:string; grade_level:string|null; student_email:string|null };
type History = { id:string; course_name:string; course_code:string|null; subject:string|null; school_year:string; final_grade:number|null; credits_earned:number; completion_status:string };
type Offering = { id:string; course_name:string; course_code:string|null; subject:string|null; department:string|null; grade_levels:string[]; credit:number|null; prerequisites:string|null; school_year:string; category:string|null };
type WindowInfo = { id:string; school_year:string; title:string; is_open:boolean; opens_at:string|null; closes_at:string|null; elective_choices_allowed:number; allow_parent_review:boolean };
type Choice = { course_offering_id:string; choice_type:"required"|"elective"|"alternate"; preference_rank:number };
type Requirement = { id:string; subject_area:string; requirement_name:string; course_code:string|null; required_credits:number|null; required_course_count:number|null; minimum_grade:number|null };
type GraduationProgress = { credits_earned:number; credits_required:number; requirements_met:boolean; graduation_plan_id:string; school_year:string };
type GraduationPlan = { plan_name:string; total_credits_required:number };

const panel:React.CSSProperties={background:"#fff",border:"1px solid #e2e8f0",borderRadius:16,padding:20,boxShadow:"0 5px 18px rgba(15,23,42,.04)"};
const muted:React.CSSProperties={color:"#64748b",fontSize:".9rem",lineHeight:1.55};
const button:React.CSSProperties={padding:"10px 14px",borderRadius:9,border:0,background:"#2563eb",color:"#fff",fontWeight:750,cursor:"pointer"};
const advanced=(name:string)=>/\b(ap|pre[ -]?ap|honors|advanced)\b/i.test(name);
const subjectKey=(o:Offering)=>String(o.subject||o.department||"Other").trim()||"Other";
const isMath=(o:Offering)=>/math|algebra|geometry|calculus/i.test(String(o.subject||"")+" "+String(o.department||"")+" "+o.course_name);
const numericGrade=(value:string|null)=>{const n=Number.parseInt(value||"",10);return Number.isFinite(n)?n:null;};
const gradeAllowed=(levels:string[]|null|undefined,grade:string)=>{if(!levels?.length)return true;const target=Number.parseInt(grade,10);return levels.some(level=>{const clean=String(level).trim();if(clean===grade)return true;const range=clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);return Boolean(range&&Number.isFinite(target)&&target>=Number(range[1])&&target<=Number(range[2]));});};
const normalizedCourse=(name:string)=>name.toLowerCase().replace(/\b(pre[ -]?ap|ap|honors|advanced)\b/g,"").replace(/[^a-z0-9]/g,"").trim();

export default function CourseSelectionPage(){
 const db=useSupabase() as any,router=useRouter();
 const [student,setStudent]=useState<Student|null>(null),[history,setHistory]=useState<History[]>([]);
 const [graduationProgress,setGraduationProgress]=useState<GraduationProgress|null>(null),[graduationPlan,setGraduationPlan]=useState<GraduationPlan|null>(null),[requirements,setRequirements]=useState<Requirement[]>([]);
 const [windowInfo,setWindowInfo]=useState<WindowInfo|null>(null),[offerings,setOfferings]=useState<Offering[]>([]);
 const [requestId,setRequestId]=useState(""),[requestStatus,setRequestStatus]=useState("draft"),[choices,setChoices]=useState<Record<string,Choice>>({});
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");

 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const {data:{user},error:authError}=await db.auth.getUser();
  if(authError||!user){router.replace("/student/login");return;}
  const {data:claim,error:claimError}=await db.rpc("claim_student_account");
  if(claimError){await db.auth.signOut();setError(claimError.message);setLoading(false);return;}
  const claimRow=Array.isArray(claim)?claim[0]:claim;
  if(!claimRow?.student_id){setError("Your Google account is not linked to an active student record.");setLoading(false);return;}
  const {data:s,error:studentError}=await db.from("students").select("id,school_id,name,grade_level,student_email").eq("id",claimRow.student_id).single();
  if(studentError)throw studentError;
  setStudent(s as Student);
  const [{data:h,error:historyError},{data:w,error:windowError}]=await Promise.all([
   db.from("student_course_history").select("id,course_name,course_code,subject,school_year,final_grade,credits_earned,completion_status").eq("student_id",s.id).order("school_year",{ascending:false}),
   db.from("course_selection_windows").select("id,school_year,title,is_open,opens_at,closes_at,elective_choices_allowed,allow_parent_review").eq("school_id",s.school_id).eq("is_open",true).order("school_year",{ascending:false}).limit(1).maybeSingle()
  ]);
  if(historyError)throw historyError;if(windowError)throw windowError;
  setHistory((h||[]) as History[]);
  if(!w){setWindowInfo(null);setOfferings([]);setLoading(false);return;}
  setWindowInfo(w as WindowInfo);
  const [{data:o,error:offeringError},{data:r,error:requestError}]=await Promise.all([
   db.from("course_offerings").select("id,course_name,course_code,subject,department,grade_levels,credit,prerequisites,school_year,category").eq("school_id",s.school_id).eq("school_year",w.school_year).eq("is_active",true).order("department").order("course_name"),
   db.from("student_course_requests").select("id,status").eq("student_id",s.id).eq("window_id",w.id).maybeSingle()
  ]);
  if(offeringError)throw offeringError;if(requestError)throw requestError;
  setOfferings((o||[]) as Offering[]);
  if(r){
   setRequestId(r.id);setRequestStatus(r.status);
   const {data:items,error:itemError}=await db.from("student_course_request_items").select("course_offering_id,choice_type,preference_rank").eq("request_id",r.id);
   if(itemError)throw itemError;
   const mapped:Record<string,Choice>={};(items||[]).forEach((item:any)=>mapped[item.course_offering_id]=item);
   setChoices(mapped);
  }else{setRequestId("");setRequestStatus("draft");setChoices({});}
  setLoading(false);
 },[db,router]);

 useEffect(()=>{void load().catch((e:any)=>{setError(e.message||"Unable to load course selection.");setLoading(false);});},[load]);

 const nextGrade=useMemo(()=>{const current=(student?.grade_level||"").trim().toUpperCase();if(current==="PK")return "K";if(current==="K")return "1";const n=numericGrade(current);return n===null?current:String(Math.min(12,n+1));},[student]);
 const eligibleOfferings=useMemo(()=>offerings.filter(o=>gradeAllowed(o.grade_levels,nextGrade)),[offerings,nextGrade]);
 const mathHistory=useMemo(()=>history.filter(h=>/math|algebra|geometry|calculus/i.test(String(h.subject||"")+" "+h.course_name)).sort((a,b)=>b.school_year.localeCompare(a.school_year))[0]||null,[history]);
 const missingRequirements=useMemo(()=>requirements.filter(req=>{const completed=history.filter(h=>{const passed=String(h.completion_status||"").toLowerCase()==="passed"||(h.final_grade!==null&&h.final_grade>=(req.minimum_grade??70));if(!passed)return false;if(req.course_code)return String(h.course_code||"").toLowerCase()===req.course_code.toLowerCase();return String(h.subject||"").toLowerCase().includes(req.subject_area.toLowerCase());});const credits=completed.reduce((sum,h)=>sum+Number(h.credits_earned||0),0);if(req.required_credits&&req.required_credits>0)return credits<req.required_credits;if(req.required_course_count&&req.required_course_count>0)return completed.length<req.required_course_count;return completed.length===0;}),[requirements,history]);
 const graduationNeed=(offering:Offering)=>missingRequirements.some(req=>req.course_code?String(offering.course_code||"").toLowerCase()===req.course_code.toLowerCase():String(offering.subject||offering.department||"").toLowerCase().includes(req.subject_area.toLowerCase()));
 const needsMathSupport=Boolean(mathHistory&&((mathHistory.final_grade!==null&&mathHistory.final_grade<75)||String(mathHistory.completion_status||"").toLowerCase()==="failed"));
 const mathOptions=eligibleOfferings.filter(isMath);
 const regularMath=mathOptions.filter(o=>!advanced(o.course_name));
 const advancedMath=mathOptions.filter(o=>advanced(o.course_name));
 const recommendedMath=needsMathSupport?(regularMath.find(r=>advancedMath.some(a=>normalizedCourse(a.course_name)===normalizedCourse(r.course_name)))||regularMath.find(r=>Boolean(r.prerequisites&&mathHistory&&(r.prerequisites.toLowerCase().includes(mathHistory.course_name.toLowerCase())||(mathHistory.course_code&&r.prerequisites.toLowerCase().includes(mathHistory.course_code.toLowerCase())))))||(regularMath.length===1?regularMath[0]:undefined)):(mathOptions.find(o=>!advanced(o.course_name))||mathOptions[0]);
 const groups=useMemo(()=>{const map=new Map<string,Offering[]>();eligibleOfferings.forEach(o=>{const key=subjectKey(o);map.set(key,[...(map.get(key)||[]),o]);});return Array.from(map.entries());},[eligibleOfferings]);
 const isWindowOpen=Boolean(windowInfo?.is_open&&(!windowInfo.opens_at||new Date(windowInfo.opens_at)<=new Date())&&(!windowInfo.closes_at||new Date(windowInfo.closes_at)>=new Date()));
 const electiveCount=Object.values(choices).filter(c=>c.choice_type==="elective").length;
 const canEdit=isWindowOpen&&["draft","returned"].includes(requestStatus);
 const setChoice=(id:string,value:string)=>{
  setChoices(current=>{const next={...current};if(value==="none"){delete next[id];return next;}
   const existing=next[id];next[id]={course_offering_id:id,choice_type:value as Choice["choice_type"],preference_rank:existing?.preference_rank||1};return next;});
 };

 async function save(submit=false){
  if(!student||!windowInfo||!canEdit)return;
  if(electiveCount>windowInfo.elective_choices_allowed){setError("Choose no more than "+windowInfo.elective_choices_allowed+" electives.");return;}
  setSaving(true);setError("");setMessage("");
  try{
   let id=requestId;
   if(!id){
    const {data,error}=await db.from("student_course_requests").insert({school_id:student.school_id,student_id:student.id,window_id:windowInfo.id,status:"draft"}).select("id").single();
    if(error)throw error;id=data.id;setRequestId(id);
   }
   const {error:deleteError}=await db.from("student_course_request_items").delete().eq("request_id",id);
   if(deleteError)throw deleteError;
   const items=Object.values(choices).map(c=>({...c,request_id:id,school_id:student.school_id}));
   if(items.length){const {error:insertError}=await db.from("student_course_request_items").insert(items);if(insertError)throw insertError;}
   if(submit){const {error:submitError}=await db.rpc("submit_student_course_request",{p_request_id:id});if(submitError)throw submitError;setRequestStatus("submitted");}
   setMessage(submit?"Your course choices have been submitted for counselor review.":"Your course choices have been saved. You can continue editing while the window is open.");
  }catch(e:any){setError(e.message||"Unable to save course choices.");}
  finally{setSaving(false);}
 }

 async function signOut(){await db.auth.signOut();router.replace("/student/login");}

 return <main style={{minHeight:"100vh",background:"#f1f5f9",color:"#0f172a",padding:"28px 18px"}}>
  <div style={{maxWidth:1120,margin:"0 auto"}}>
   <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:14,flexWrap:"wrap",marginBottom:22}}>
    <div><div style={{fontSize:12,fontWeight:850,letterSpacing:2,color:"#6d28d9"}}>ELEVATED · STUDENT PORTAL</div><h1 style={{fontSize:32,margin:"7px 0"}}>Course Selection</h1><p style={muted}>Review your course history, see suggested next steps, and submit your course requests.</p></div>
    <div style={{display:"flex",gap:10,alignItems:"center"}}><Link href="/student-scheduler" style={{color:"#2563eb",fontWeight:700}}>View schedule</Link><button style={{...button,background:"#475569"}} onClick={signOut}>Sign out</button></div>
   </header>
   {error&&<div role="alert" style={{...panel,borderColor:"#fecaca",color:"#991b1b",marginBottom:14}}>{error}</div>}
   {message&&<div role="status" style={{...panel,borderColor:"#bfdbfe",color:"#1e40af",marginBottom:14}}>{message}</div>}
   {loading?<section style={panel}>Loading your student record and course options…</section>:student&&<>
    <section style={{...panel,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:14,marginBottom:16}}>
     <div><small style={muted}>STUDENT</small><h2 style={{margin:"5px 0"}}>{student.name}</h2></div>
     <div><small style={muted}>CURRENT GRADE</small><h3 style={{margin:"5px 0"}}>{student.grade_level||"—"}</h3></div>
     <div><small style={muted}>NEXT YEAR GRADE</small><h3 style={{margin:"5px 0"}}>{nextGrade||"—"}</h3></div>
     <div><small style={muted}>COURSE HISTORY</small><h3 style={{margin:"5px 0"}}>{history.length} course records</h3></div>
    </section>
    {windowInfo&&isWindowOpen&&<CoursePlanningAssistant schoolYear={windowInfo.school_year}/>}
    {graduationProgress&&<section style={{...panel,marginBottom:16}}><h2 style={{marginTop:0}}>Graduation progress</h2><p style={muted}>{graduationPlan?.plan_name||"Your assigned graduation plan"} · {graduationProgress.school_year}</p><div style={{display:"flex",gap:24,flexWrap:"wrap"}}><b>{graduationProgress.credits_earned} / {graduationProgress.credits_required||graduationPlan?.total_credits_required||"—"} credits earned</b><b>{missingRequirements.length} required areas still need review</b></div>{missingRequirements.length>0&&<ul style={{color:"#475569",lineHeight:1.7}}>{missingRequirements.map(req=><li key={req.id}>{req.requirement_name} ({req.subject_area}){req.course_code?" · "+req.course_code:""}</li>)}</ul>}</section>}
   {!windowInfo?<section style={panel}><h2>No course selection window is open</h2><p style={muted}>Your school has not opened course selection yet. Check back when your counselor announces the registration period.</p></section>:<>
     <section style={{...panel,marginBottom:16}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
       <div><small style={{color:"#6d28d9",fontWeight:800,letterSpacing:1}}>REGISTRATION PERIOD · {windowInfo.school_year}</small><h2 style={{margin:"5px 0"}}>{windowInfo.title}</h2><p style={muted}>{windowInfo.closes_at?"Selection closes "+new Date(windowInfo.closes_at).toLocaleString():"Your counselor will announce the closing date."}</p></div>
       <div style={{textAlign:"right"}}><div style={{fontWeight:800,fontSize:20}}>{electiveCount}/{windowInfo.elective_choices_allowed}</div><small style={muted}>Elective choices</small><div style={{marginTop:8,fontSize:12,fontWeight:750,color:requestStatus==="submitted"?"#047857":"#92400e"}}>{requestStatus.replaceAll("_"," ").toUpperCase()}</div></div>
      </div>
      {!isWindowOpen&&<p style={{...muted,color:"#b45309"}}>The course selection window is currently closed. Your saved choices are still available to review.</p>}
      {windowInfo.allow_parent_review&&<p style={{...muted,fontSize:".82rem"}}>You may review your choices with a parent or guardian before submitting.</p>}
     </section>
     <section style={{...panel,marginBottom:16}}>
      <h2 style={{marginTop:0}}>Your previous courses</h2>
      {history.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}><thead><tr>{["Course","School year","Final grade","Credits earned","Result"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid #e2e8f0",color:"#64748b"}}>{x}</th>)}</tr></thead><tbody>{history.map(h=><tr key={h.id} style={{borderBottom:"1px solid #f1f5f9"}}><td style={{padding:9}}>{h.course_name}</td><td>{h.school_year}</td><td>{h.final_grade??"—"}</td><td>{h.credits_earned}</td><td>{h.completion_status.replaceAll("_"," ")}</td></tr>)}</tbody></table></div>:<p style={muted}>Your transcript or course history has not been loaded yet. Recommendations will improve when your school imports your completed courses and grades.</p>}
     </section>
     <section style={{...panel,marginBottom:16}}>
      <h2 style={{marginTop:0}}>Course suggestions</h2>
      <p style={muted}>These suggestions use your recorded course history and the courses offered for your next grade. They are planning guidance—not a final placement decision.</p>
      {needsMathSupport&&<div style={{padding:14,borderRadius:12,background:"#fff7ed",border:"1px solid #fed7aa",marginBottom:12}}>
       <b>Math recommendation: consider the regular course sequence.</b>
       <p style={{...muted,marginBottom:0}}>Your latest recorded math result was {mathHistory?.final_grade??"not passing"}. ElevatEd recommends reviewing the regular math option first. Advanced / Pre-AP options remain visible for discussion with your counselor.</p>
      </div>}
      {!eligibleOfferings.length?<p style={muted}>No active course offerings were found for grade {nextGrade} and school year {windowInfo.school_year}. Ask the school scheduler to publish the course catalog.</p>:groups.map(([group,items])=><div key={group} style={{padding:"12px 0",borderTop:"1px solid #e2e8f0"}}>
       <h3 style={{margin:"0 0 10px"}}>{group}</h3>
       <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(255px,1fr))",gap:10}}>
        {items.map(o=>{
         const recommended=isMath(o)&&recommendedMath?.id===o.id;
         const advancedAlternative=isMath(o)&&needsMathSupport&&advanced(o.course_name);
         return <article key={o.id} style={{border:"1px solid "+(recommended?"#93c5fd":"#e2e8f0"),borderRadius:12,padding:13,background:recommended?"#eff6ff":"#fff"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"start"}}><b>{o.course_name}</b>{graduationNeed(o)?<span style={{fontSize:11,fontWeight:800,color:"#1d4ed8"}}>GRADUATION NEED</span>:recommended?<span style={{fontSize:11,fontWeight:800,color:"#1d4ed8"}}>SUGGESTED</span>:advancedAlternative?<span style={{fontSize:11,fontWeight:800,color:"#92400e"}}>ADVANCED OPTION</span>:null}</div>
          <p style={{...muted,fontSize:".8rem",margin:"5px 0"}}>{o.course_code||"No course code"} · {o.credit??"Credit TBD"} credits</p>
          {o.prerequisites&&<p style={{...muted,fontSize:".8rem",margin:"5px 0"}}>Prerequisite: {o.prerequisites} · Counselor verification may be needed.</p>}
          {canEdit?<select aria-label={"Select "+o.course_name} value={choices[o.id]?.choice_type||"none"} onChange={e=>setChoice(o.id,e.target.value)} style={{width:"100%",padding:9,border:"1px solid #cbd5e1",borderRadius:8,background:"#fff",color:"#0f172a",marginTop:8}}>
           <option value="none">Not selected</option><option value="required">Core / required course</option><option value="elective">Elective choice</option><option value="alternate">Alternate choice</option>
          </select>:choices[o.id]?<p style={{fontWeight:700,color:"#334155"}}>{choices[o.id].choice_type}</p>:null}
         </article>;
        })}
       </div>
      </div>)}
      {eligibleOfferings.length>0&&<p style={{...muted,fontSize:".82rem",marginTop:12}}>You may choose up to {windowInfo.elective_choices_allowed} electives and list alternate choices. Prerequisites and graduation requirements must be confirmed by your counselor.</p>}
     </section>
     <section style={{...panel,display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div><b>Ready to save your choices?</b><p style={{...muted,margin:"4px 0 0"}}>Draft and returned requests can be edited while the window is open. After submission, your choices are locked until a counselor returns the request.</p></div>
      <div style={{display:"flex",gap:9}}><button disabled={!canEdit||saving} style={{...button,background:"#475569",opacity:canEdit?1:.5}} onClick={()=>save(false)}>{saving?"Saving…":"Save choices"}</button><button disabled={!canEdit||saving} style={{...button,opacity:canEdit?1:.5}} onClick={()=>save(true)}>Submit to counselor</button></div>
     </section>
    </>}
   </>}
   <footer style={{textAlign:"center",color:"#94a3b8",fontSize:12,padding:24}}>ELEVATED · STUDENT COURSE PLANNING · YOUR RECORDS ARE PRIVATE</footer>
  </div>
 </main>;
}
