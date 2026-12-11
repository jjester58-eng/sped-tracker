"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
type Student = { id: string; name: string; school_id?: string | null };
type Goal = { id: string; goal_number: number | null; goal_description: string; subject: string | null };
type Teacher = { id: string; name: string };
const ACCOMMODATIONS = ["Extended time","Oral reading / read aloud","Frequent breaks","Visual aids / graphic organizers","Small-group setting","Reduced distractions","Calculator / formula sheet","Clarified or repeated directions","Chunked assignments","Preferential seating"];
const STARTERS = ["When presented with…","With the support of…","Student demonstrated progress by…","Student completed… with …% accuracy.","During this observation…","The student independently…","After using the accommodation…","Next step: …"];
export default function CaseManagerGuidedEntry({student,goals,supabase,teachers,onSaved}:{student:Student;goals:Goal[];supabase:any;teachers:Teacher[];onSaved?:()=>Promise<void>|void}) {
 const [goalId,setGoalId]=useState(""),[teacher,setTeacher]=useState(""),[period,setPeriod]=useState(""),[subject,setSubject]=useState(""),[reviewDate,setReviewDate]=useState(new Date().toLocaleDateString("en-CA")),[measure,setMeasure]=useState(""),[result,setResult]=useState(""),[notes,setNotes]=useState(""),[accommodations,setAccommodations]=useState<string[]>([]),[saving,setSaving]=useState(false),[generating,setGenerating]=useState(false),[draft,setDraft]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{
  setGoalId("");setTeacher("");setPeriod("");setSubject("");setMeasure("");setResult("");setNotes("");setAccommodations([]);setDraft("");setMessage("");
  setReviewDate(new Date().toLocaleDateString("en-CA"));
 },[student.id]);
 const selectedGoal=useMemo(()=>goals.find(g=>g.id===goalId),[goals,goalId]);
 const toggle=(item:string)=>setAccommodations(p=>p.includes(item)?p.filter(x=>x!==item):[...p,item]);
 const insertStarter=(s:string)=>setNotes(p=>p?p.trimEnd()+" "+s:s);
 const improve=async()=>{
  if(!notes.trim()){setMessage("Enter observation notes before asking AI to improve them.");return;}
  if(!student.school_id){setMessage("This student record is missing its campus link. AI cannot be requested.");return;}
  setGenerating(true);setMessage("");setDraft("");
  try{
   const [{data:sessionData},{data:school,error:schoolError}]=await Promise.all([supabase.auth.getSession(),supabase.from("schools").select("id,district_id").eq("id",student.school_id).maybeSingle()]);
   if(schoolError||!school?.district_id)throw new Error("District scope could not be verified.");
   const token=sessionData?.session?.access_token;if(!token)throw new Error("Please sign in again before using the documentation assistant.");
   const response=await fetch("/api/ai/page-scoped-sped",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},cache:"no-store",body:JSON.stringify({districtId:school.district_id,schoolId:school.id,studentId:student.id,task:"improve_notes",notes,accommodations,goal:selectedGoal?{subject:selectedGoal.subject,criteria:selectedGoal.goal_description}:null,measure,result,reviewDate})});
   const payload=await response.json();if(!response.ok)throw new Error(payload.error||"The AI assistant is not available.");
   setDraft(payload.answer||"");setMessage("AI produced an editable draft. Review it carefully; nothing has been saved.");
  }catch(e:any){setMessage(e?.message||"The documentation assistant could not complete the request.");}finally{setGenerating(false);}
 };
 const save=async()=>{
  if(!notes.trim()){setMessage("Enter progress notes before saving.");return;}setSaving(true);setMessage("");
  try{
   const progressNotes=[teacher.trim()?`Recorded by: ${teacher.trim()}`:"",period.trim()?`Period: ${period.trim()}`:"",subject.trim()?`Class: ${subject.trim()}`:"",measure.trim()?`Measure: ${measure.trim()}`:"",result.trim()?`Result: ${result.trim()}`:"",notes.trim()].filter(Boolean).join(" | ");
   const {error}=await supabase.rpc("submit_weekly_progress",{p_student_id:student.id,p_progress_notes:progressNotes,p_accommodations_used:accommodations.join(", ")||null,p_review_date:reviewDate,p_goal_id:goalId||null});if(error)throw error;
   setNotes("");setResult("");setMeasure("");setAccommodations([]);setDraft("");await onSaved?.();setMessage("Progress entry saved and the student timeline has been refreshed.");
  }catch(e:any){setMessage(e?.message||"Progress entry could not be saved.");}finally{setSaving(false);}
 };
 const field:CSSProperties={width:"100%",boxSizing:"border-box",padding:"0.65rem 0.75rem",border:"1px solid #cbd5e1",borderRadius:"0.55rem",background:"#fff",color:"#0f172a",font:"inherit"};
 const label:CSSProperties={display:"grid",gap:"0.35rem",color:"#334155",fontSize:"0.8rem",fontWeight:700};
 return <section aria-labelledby="case-guided-entry-title" style={{background:"#fbf9fd",border:"1px solid #d8cce7",borderRadius:"1rem",padding:"1.25rem 1.4rem",margin:"0 0 1.5rem",color:"#292333"}}>
  <div style={{display:"flex",justifyContent:"space-between",gap:"1rem",flexWrap:"wrap",alignItems:"start"}}><div><div style={{color:"#72538f",fontSize:"0.7rem",fontWeight:800,letterSpacing:"0.08em"}}>CASE MANAGER WORKFLOW</div><h2 id="case-guided-entry-title" style={{margin:"0.3rem 0",fontSize:"1.2rem",color:"#292333"}}>Guided progress documentation</h2><p style={{margin:0,color:"#655d6d",fontSize:"0.85rem"}}>One student per entry · {student.name} · select the goal, record the observation, and document supports actually provided.</p></div><span style={{fontSize:"0.72rem",fontWeight:700,color:"#72538f"}}>EDITABLE · STAFF REVIEW REQUIRED</span></div>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(175px,1fr))",gap:"0.75rem",marginTop:"1rem"}}>
   <label style={label}>IEP goal<select style={field} value={goalId} onChange={e=>setGoalId(e.target.value)}><option value="">General progress / no goal selected</option>{goals.map((g,i)=><option key={g.id} value={g.id}>Goal #{g.goal_number||i+1} · {g.subject||"IEP goal"}</option>)}</select></label>
   <label style={label}>Teacher / staff<select style={field} value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">Select staff (optional)</option>{teachers.map(t=><option key={t.id} value={t.name}>{t.name}</option>)}</select></label>
   <label style={label}>Period<input style={field} value={period} onChange={e=>setPeriod(e.target.value)} placeholder="e.g. 2A / 5B"/></label>
   <label style={label}>Subject / class<input style={field} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="e.g. English II"/></label>
   <label style={label}>Review date<input style={field} type="date" value={reviewDate} onChange={e=>setReviewDate(e.target.value)}/></label>
   <label style={label}>Measure / skill<input style={field} value={measure} onChange={e=>setMeasure(e.target.value)} placeholder="e.g. Reading fluency"/></label>
   <label style={label}>Result<input style={field} value={result} onChange={e=>setResult(e.target.value)} placeholder="e.g. 104 WPM / 80%"/></label>
  </div>
  {selectedGoal&&<div style={{marginTop:"0.8rem",padding:"0.75rem",background:"#f1ebf7",borderRadius:"0.6rem",color:"#49375b",fontSize:"0.82rem"}}><strong>Selected goal criteria:</strong> {selectedGoal.goal_description}</div>}
  <div style={{marginTop:"1rem"}}><h3 style={{fontSize:"0.9rem",margin:"0 0 0.55rem",color:"#292333"}}>Accommodations used</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:"0.5rem"}}>{ACCOMMODATIONS.map(a=><label key={a} style={{display:"flex",gap:"0.5rem",alignItems:"center",padding:"0.55rem 0.65rem",background:accommodations.includes(a)?"#ece3f6":"#fff",border:"1px solid #d6cbdF",borderRadius:"0.5rem",color:"#49375b",fontSize:"0.78rem"}}><input type="checkbox" checked={accommodations.includes(a)} onChange={()=>toggle(a)}/>{a}</label>)}</div></div>
  <div style={{marginTop:"1rem"}}><h3 style={{fontSize:"0.9rem",margin:"0 0 0.55rem",color:"#292333"}}>Sentence starters</h3><div style={{display:"flex",gap:"0.45rem",flexWrap:"wrap"}}>{STARTERS.map(s=><button key={s} type="button" onClick={()=>insertStarter(s)} style={{border:"1px solid #9a83b1",borderRadius:"999px",padding:"0.4rem 0.7rem",background:"#fff",color:"#553d6d",fontSize:"0.75rem",fontWeight:700,cursor:"pointer"}}>{s}</button>)}</div></div>
  <label style={{...label,marginTop:"1rem"}}>Observation / progress notes<textarea rows={4} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Describe the skill, accuracy, independence, prompting, and response to accommodations…" style={{...field,resize:"vertical"}}/></label>
  <div style={{display:"flex",flexWrap:"wrap",gap:"0.6rem",marginTop:"0.85rem"}}><button type="button" disabled={generating} onClick={improve} style={{border:0,borderRadius:"0.55rem",padding:"0.7rem 0.9rem",background:"#4338ca",color:"#fff",fontWeight:700,cursor:generating?"wait":"pointer"}}>{generating?"Improving notes…":"✨ Improve My Documentation"}</button><button type="button" disabled={saving} onClick={save} style={{border:0,borderRadius:"0.55rem",padding:"0.7rem 0.9rem",background:"#553d6d",color:"#fff",fontWeight:700,cursor:saving?"wait":"pointer"}}>{saving?"Saving…":"Save progress entry"}</button></div>
  {draft&&<div style={{marginTop:"1rem",border:"1px solid #c7d2fe",borderRadius:"0.65rem",padding:"0.9rem",background:"#eef2ff",color:"#1e1b4b"}}><div style={{fontSize:"0.7rem",fontWeight:800,letterSpacing:"0.06em",textTransform:"uppercase",color:"#4338ca"}}>AI-generated draft · Not saved</div><textarea rows={6} value={draft} onChange={e=>setDraft(e.target.value)} style={{...field,marginTop:"0.55rem",background:"#fff",color:"#1e1b4b"}}/><div style={{display:"flex",gap:"0.5rem",flexWrap:"wrap",marginTop:"0.6rem"}}><button type="button" onClick={()=>setNotes(draft)} style={{border:"1px solid #a5b4fc",borderRadius:"0.5rem",padding:"0.5rem 0.75rem",background:"#fff",color:"#312e81",fontWeight:700}}>Use draft in notes (review first)</button><button type="button" onClick={()=>setDraft("")} style={{border:"1px solid #cbd5e1",borderRadius:"0.5rem",padding:"0.5rem 0.75rem",background:"#fff",color:"#334155"}}>Discard draft</button></div></div>}
  {message&&<p role="status" style={{margin:"0.8rem 0 0",color:"#49375b",fontSize:"0.82rem"}}>{message}</p>}
  <p style={{margin:"0.8rem 0 0",color:"#7c7187",fontSize:"0.7rem",lineHeight:1.5}}>AI receives only the notes, selected goal criteria, measure/result, date, and accommodations submitted in this action. It does not retrieve other student records. Generated language remains an editable draft and is never saved automatically. AI requires district approval, permissions, and usage controls.</p>
 </section>;
}
