"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSupabase } from "@/lib/useSupabase";

type StudentIdentity = { student_id:string; school_id:string; student_name:string };
type WindowRow = { id:string; school_id:string; school_year:string; title:string; opens_at:string|null; closes_at:string|null; is_open:boolean; allow_parent_review:boolean; elective_choices_allowed:number };
type Course = { id:string; course_name:string; course_code:string|null; subject:string|null; department:string|null; grade_levels:string[]; credit:number|null; prerequisites:string|null; category:string|null; period_rule:string|null; schedule_model:string|null };
type RequestRow = { id:string; status:string; student_notes:string|null; submitted_at:string|null; window_id:string };
type Item = { id:string; request_id:string; course_offering_id:string; choice_type:"required"|"elective"|"alternate"; preference_rank:number };
type StudentRecord = { grade_level:string|null };
const page:React.CSSProperties={maxWidth:1050,margin:"0 auto",padding:"34px 22px 70px"};
const panel:React.CSSProperties={background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:22,marginTop:18,color:"#172033"};
const field:React.CSSProperties={display:"grid",gap:6,fontSize:13,fontWeight:700,color:"#334155"};
const control:React.CSSProperties={width:"100%",padding:"10px 12px",border:"1px solid #cbd5e1",borderRadius:8,background:"#fff",color:"#172033",font:"inherit"};
const primary:React.CSSProperties={border:0,borderRadius:8,padding:"11px 16px",background:"#315fa8",color:"#fff",fontWeight:800,cursor:"pointer"};

function gradeNumber(value:string|null){const match=(value||"").match(/\d{1,2}/);return match?Number(match[0]):null;}
function courseForGrade(course:Course,grade:number|null){
  if(!grade || !course.grade_levels?.length) return true;
  return course.grade_levels.some(value=>{const n=gradeNumber(value);return n===null || n===grade;});
}

export default function CourseSelectionPage(){
  const supabase=useSupabase();
  const db=supabase as any;
  const [identity,setIdentity]=useState<StudentIdentity|null>(null);
  const [grade,setGrade]=useState<string|null>(null);
  const [windows,setWindows]=useState<WindowRow[]>([]);
  const [windowId,setWindowId]=useState("");
  const [courses,setCourses]=useState<Course[]>([]);
  const [request,setRequest]=useState<RequestRow|null>(null);
  const [items,setItems]=useState<Item[]>([]);
  const [selectedCourse,setSelectedCourse]=useState("");
  const [choiceType,setChoiceType]=useState<"required"|"elective"|"alternate">("elective");
  const [studentNotes,setStudentNotes]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [search,setSearch]=useState("");

  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const {data:{user},error:userError}=await supabase.auth.getUser();
        if(userError||!user) throw new Error("Student sign-in is not active for this account. Your district must provision your ElevatEd student login before you can submit course requests.");
        const {data:claimed,error:claimError}=await db.rpc("claim_student_account");
        if(claimError) throw new Error(claimError.message||"Your account could not be matched to an active student record. Contact your school office.");
        const row=Array.isArray(claimed)?claimed[0]:claimed;
        if(!row?.student_id||!row?.school_id) throw new Error("No active student record matches this verified sign-in.");
        const {data:student,error:studentError}=await db.from("students").select("grade_level").eq("id",row.student_id).single();
        if(studentError) throw new Error("Your grade level could not be loaded.");
        if(active){setIdentity(row);setGrade((student as StudentRecord)?.grade_level||null);}
      }catch(e:any){if(active)setError(e?.message||"Unable to open course selection.");}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[supabase]);

  const loadWindows=useCallback(async()=>{
    if(!identity)return;
    const {data,error:windowError}=await db.from("course_selection_windows")
      .select("id,school_id,school_year,title,opens_at,closes_at,is_open,allow_parent_review,elective_choices_allowed")
      .eq("school_id",identity.school_id).eq("is_open",true).order("school_year",{ascending:false});
    if(windowError){setError(windowError.message);return;}
    setWindows(data||[]);
    if(data?.length&&!data.some((w:WindowRow)=>w.id===windowId))setWindowId(data[0].id);
  },[identity,windowId]);

  useEffect(()=>{loadWindows();},[loadWindows]);

  useEffect(()=>{
    let active=true;
    (async()=>{
      if(!identity||!windowId){setCourses([]);setRequest(null);setItems([]);return;}
      const selectedWindow=windows.find(w=>w.id===windowId);
      if(!selectedWindow)return;
      const [{data:catalog,error:catalogError},{data:existing,error:requestError}]=await Promise.all([
        db.from("course_offerings").select("id,course_name,course_code,subject,department,grade_levels,credit,prerequisites,category,period_rule,schedule_model").eq("school_id",identity.school_id).eq("school_year",selectedWindow.school_year).eq("is_active",true).order("department").order("course_name"),
        db.from("student_course_requests").select("id,status,student_notes,submitted_at,window_id").eq("student_id",identity.student_id).eq("window_id",windowId).maybeSingle()
      ]);
      if(catalogError||requestError){if(active)setError(catalogError?.message||requestError?.message||"Unable to load course selection.");return;}
      if(!active)return;
      setCourses(catalog||[]);
      setRequest(existing||null);
      setStudentNotes(existing?.student_notes||"");
      if(existing?.id){
        const {data:requestItems,error:itemError}=await db.from("student_course_request_items").select("id,request_id,course_offering_id,choice_type,preference_rank").eq("request_id",existing.id).order("preference_rank");
        if(itemError)setError(itemError.message);else setItems(requestItems||[]);
      }else setItems([]);
    })();
    return()=>{active=false;};
  },[identity,windowId,windows]);

  const selectedWindow=windows.find(w=>w.id===windowId)||null;
  const editable=Boolean(selectedWindow&&(!request||["draft","returned"].includes(request.status)));
  const gradeValue=gradeNumber(grade);
  const eligibleCourses=useMemo(()=>courses.filter(c=>courseForGrade(c,gradeValue)&&(!search.trim()||(c.course_name+" "+(c.course_code||"")+" "+(c.department||"")).toLowerCase().includes(search.toLowerCase()))),[courses,gradeValue,search]);
  const electiveCount=items.filter(i=>i.choice_type==="elective").length;
  const itemCourse=(id:string)=>courses.find(c=>c.id===id);

  async function ensureDraft():Promise<RequestRow>{
    if(request)return request;
    if(!selectedWindow||!identity)throw new Error("No open course selection window is available.");
    const {data,error:insertError}=await db.from("student_course_requests").insert({
      school_id:identity.school_id,student_id:identity.student_id,window_id:selectedWindow.id,status:"draft"
    }).select("id,status,student_notes,submitted_at,window_id").single();
    if(insertError)throw new Error(insertError.message);
    setRequest(data);
    return data;
  }

  async function addCourse(){
    if(!editable||saving||!selectedCourse)return;
    if(items.some(i=>i.course_offering_id===selectedCourse)){setError("That course is already in your request.");return;}
    if(choiceType==="elective"&&selectedWindow&&electiveCount>=selectedWindow.elective_choices_allowed){setError("You have reached the elective choice limit for this window.");return;}
    setSaving(true);setError("");setMessage("");
    try{
      const draft=await ensureDraft();
      const rank=items.reduce((max,i)=>Math.max(max,i.preference_rank),0)+1;
      const {data,error:insertError}=await db.from("student_course_request_items").insert({
        request_id:draft.id,school_id:identity!.school_id,course_offering_id:selectedCourse,choice_type:choiceType,preference_rank:rank
      }).select("id,request_id,course_offering_id,choice_type,preference_rank").single();
      if(insertError)throw new Error(insertError.message);
      setItems(current=>[...current,data].sort((a,b)=>a.preference_rank-b.preference_rank));
      setSelectedCourse("");setMessage("Course added to your request.");
    }catch(e:any){setError(e?.message||"Unable to add course.");}
    finally{setSaving(false);}
  }

  async function removeItem(item:Item){
    if(!editable||saving)return;
    setSaving(true);setError("");setMessage("");
    const {error:deleteError}=await db.from("student_course_request_items").delete().eq("id",item.id).eq("request_id",request?.id);
    if(deleteError)setError(deleteError.message);
    else{setItems(current=>current.filter(i=>i.id!==item.id));setMessage("Course removed.");}
    setSaving(false);
  }

  async function saveNotes(){
    if(!request||!editable)return;
    setSaving(true);setError("");setMessage("");
    const {error:updateError}=await db.from("student_course_requests").update({student_notes:studentNotes}).eq("id",request.id);
    if(updateError)setError(updateError.message);
    else setMessage("Your note was saved.");
    setSaving(false);
  }

  async function submitRequest(){
    if(!request||!items.length||saving)return;
    setSaving(true);setError("");setMessage("");
    const {error:submitError}=await db.rpc("submit_student_course_request",{p_request_id:request.id});
    if(submitError)setError(submitError.message);
    else{setRequest(current=>current?{...current,status:"submitted",submitted_at:new Date().toISOString()}:current);setMessage("Your course requests have been submitted. Contact your counselor if you need to make a correction.");}
    setSaving(false);
  }

  return <main style={page}>
    <header><p style={{color:"#64748b",fontWeight:800,letterSpacing:1.5,fontSize:11}}>ELEVATED · STUDENT COURSE PLANNING</p><h1 style={{fontSize:34,margin:"4px 0"}}>Course Requests</h1><p style={{color:"#64748b",margin:0}}>Choose courses for the upcoming school year. Your counselor will review your selections.</p></header>
    {loading&&<section style={panel}>Checking your student account…</section>}
    {error&&<div role="alert" style={{...panel,borderColor:"#dc2626",color:"#991b1b"}}>{error}</div>}
    {message&&<div role="status" style={{...panel,borderColor:"#16a34a",color:"#166534"}}>{message}</div>}
    {!loading&&identity&&<section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:16,flexWrap:"wrap",alignItems:"start"}}>
        <div><h2 style={{margin:"0 0 5px"}}>{identity.student_name}</h2><p style={{margin:0,color:"#64748b"}}>Grade {grade||"—"} · {selectedWindow?.school_year||"No active window"}</p></div>
        {windows.length>0&&<label style={field}>Course selection window<select style={control} value={windowId} onChange={e=>setWindowId(e.target.value)}>{windows.map(w=><option key={w.id} value={w.id}>{w.title} · {w.school_year}</option>)}</select></label>}
      </div>
      {!windows.length&&<p style={{marginBottom:0,color:"#64748b"}}>There is no open course selection window for your campus right now. Check with your counselor.</p>}
      {selectedWindow&&<><div style={{marginTop:18,padding:12,background:"#eff6ff",borderRadius:9,color:"#1e3a8a",fontSize:13}}>You may choose up to {selectedWindow.elective_choices_allowed} elective options. Course prerequisites are shown for guidance and must be verified by your counselor. Grade-level filtering is based on your current student record.</div>
        {request&&<p style={{fontWeight:800,color:request.status==="submitted"||request.status==="approved"||request.status==="scheduled"?"#166534":"#854d0e"}}>Request status: {request.status.replace("_"," ").toUpperCase()}</p>}
        {editable&&<div style={{display:"grid",gridTemplateColumns:"minmax(220px,1.5fr) minmax(140px,.6fr) auto",gap:10,alignItems:"end",marginTop:16}}>
          <label style={field}>Find a course<input style={control} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search course or department"/></label>
          <label style={field}>Request type<select style={control} value={choiceType} onChange={e=>setChoiceType(e.target.value as any)}><option value="required">Required</option><option value="elective">Elective</option><option value="alternate">Alternate</option></select></label>
          <button style={primary} onClick={addCourse} disabled={!selectedCourse||saving}>Add course</button>
        </div>}
        {editable&&<label style={{...field,marginTop:10}}>Select course<select style={control} value={selectedCourse} onChange={e=>setSelectedCourse(e.target.value)}><option value="">Choose a course…</option>{eligibleCourses.filter(c=>!items.some(i=>i.course_offering_id===c.id)).map(c=><option key={c.id} value={c.id}>{c.course_name}{c.course_code?" · "+c.course_code:""}{c.department?" · "+c.department:""}</option>)}</select></label>}
        <div style={{marginTop:20,overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}><thead><tr style={{textAlign:"left",background:"#f1f5f9"}}>{["Priority","Course","Type","Prerequisite / Notes",...(editable?[""]:[])].map(h=><th key={h} style={{padding:10,color:"#334155"}}>{h}</th>)}{editable&&<th style={{padding:10}}>Action</th>}</tr></thead><tbody>
          {items.map((item,index)=>{const course=itemCourse(item.course_offering_id);return <tr key={item.id}><td style={{padding:10,borderBottom:"1px solid #e2e8f0"}}>{item.preference_rank}</td><td style={{padding:10,borderBottom:"1px solid #e2e8f0"}}><strong>{course?.course_name||"Course unavailable"}</strong><div style={{color:"#64748b",fontSize:12}}>{course?.course_code||course?.department||""}</div></td><td style={{padding:10,borderBottom:"1px solid #e2e8f0"}}>{item.choice_type}</td><td style={{padding:10,borderBottom:"1px solid #e2e8f0",color:"#64748b"}}>{course?.prerequisites||"No prerequisite listed"}</td>{editable&&<td style={{padding:10,borderBottom:"1px solid #e2e8f0"}}><button onClick={()=>removeItem(item)} disabled={saving} style={{border:"1px solid #cbd5e1",borderRadius:7,padding:"6px 9px",background:"#fff",color:"#991b1b"}}>Remove</button></td>}</tr>;})}
          {!items.length&&<tr><td colSpan={5} style={{padding:22,textAlign:"center",color:"#64748b"}}>No courses selected yet.</td></tr>}
        </tbody></table></div>
        {editable&&<><label style={{...field,marginTop:18}}>Note for your counselor<textarea style={{...control,minHeight:84}} value={studentNotes} onChange={e=>setStudentNotes(e.target.value)} placeholder="Optional: explain a course interest or scheduling concern."/></label><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",marginTop:12,flexWrap:"wrap"}}><button onClick={saveNotes} disabled={!request||saving} style={{...primary,background:"#475569"}}>Save note</button><button onClick={submitRequest} disabled={!request||!items.length||saving} style={primary}>{saving?"Submitting…":"Submit course requests"}</button></div></>}
        {!editable&&<p style={{color:"#64748b"}}>Your request is locked while it is being reviewed. Contact your counselor if something needs to change.</p>}
      </>}
    </section>}
    <p style={{fontSize:12,color:"#94a3b8",marginTop:20}}>Course selection is a request, not a guaranteed placement or final schedule. Counselors review prerequisites, graduation needs, course availability, and scheduling conflicts.</p>
    <div style={{marginTop:22}}><Link href="/workspace" style={{color:"#315fa8"}}>Return to ElevatEd workspace</Link></div>
  </main>;
}
