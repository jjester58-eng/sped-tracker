"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type School={id:string;district_id:string;name:string;school_code:string|null};
type WindowRow={id:string;school_id:string;school_year:string;title:string;opens_at:string|null;closes_at:string|null;is_open:boolean;allow_parent_review:boolean;elective_choices_allowed:number};
type RequestRow={id:string;student_id:string;status:string;student_notes:string|null;counselor_notes:string|null;reviewed_by:string|null;reviewed_at:string|null;submitted_at:string|null;created_at:string;window_id:string};
type RequestItem={id:string;request_id:string;course_offering_id:string;choice_type:string;preference_rank:number};
type Student={id:string;name:string;grade_level:string|null};
type Course={id:string;course_name:string;course_code:string|null;department:string|null};
const years=["2026-27","2027-28","2028-29"];
const page:React.CSSProperties={maxWidth:1400,margin:"0 auto",padding:"32px 22px 70px",color:"#f5f1f8"};
const panel:React.CSSProperties={background:"#393541",border:"1px solid #514a5b",borderRadius:13,padding:18,marginTop:18};
const control:React.CSSProperties={width:"100%",minWidth:130,padding:"9px 10px",border:"1px solid #81768e",borderRadius:7,background:"#fff",color:"#292431",font:"inherit"};
const label:React.CSSProperties={display:"grid",gap:6,fontSize:12,fontWeight:800,color:"#ded5e7"};
const button:React.CSSProperties={border:"1px solid #a98acb",borderRadius:8,background:"#8064a8",color:"#fff",padding:"10px 13px",fontWeight:800,cursor:"pointer"};
const statusLabel=(status:string)=>status.replaceAll("_"," ").toUpperCase();

export default function CourseRequestsPage(){
  const supabase=useSupabase();const router=useRouter();const db=supabase as any;
  const [schools,setSchools]=useState<School[]>([]);const [schoolId,setSchoolId]=useState("");const [year,setYear]=useState("2026-27");
  const [userId,setUserId]=useState("");const [authorized,setAuthorized]=useState(false);const [platformAdmin,setPlatformAdmin]=useState(false);const [adminSchoolIds,setAdminSchoolIds]=useState<string[]>([]);const [adminDistrictIds,setAdminDistrictIds]=useState<string[]>([]);const [checked,setChecked]=useState(false);
  const [windowRow,setWindowRow]=useState<WindowRow|null>(null);const [opensAt,setOpensAt]=useState("");const [closesAt,setClosesAt]=useState("");const [electiveLimit,setElectiveLimit]=useState("6");const [windowTitle,setWindowTitle]=useState("Course Selection");
  const [requests,setRequests]=useState<RequestRow[]>([]);const [items,setItems]=useState<RequestItem[]>([]);const [students,setStudents]=useState<Student[]>([]);const [courses,setCourses]=useState<Course[]>([]);
  const [selectedRequest,setSelectedRequest]=useState("");const [reviewStatus,setReviewStatus]=useState("under_review");const [counselorNotes,setCounselorNotes]=useState("");
  const [loading,setLoading]=useState(false);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");const [filter,setFilter]=useState("all");const [search,setSearch]=useState("");

  useEffect(()=>{let active=true;(async()=>{
    try{
      const {data:{user},error:userError}=await supabase.auth.getUser();if(userError||!user){router.replace("/admin/login");return;}
      const [{data:platformAdmin,error:platformError},{data:memberships,error:membershipError}]=await Promise.all([
        db.rpc("is_platform_admin"),db.from("user_memberships").select("district_id,school_id,role,enabled_modules").eq("user_id",user.id).eq("is_active",true)
      ]);
      if(platformError||membershipError)throw new Error("Course request permissions could not be verified.");
      const rows=memberships||[];const adminRows=rows.filter((m:any)=>["district_admin","school_admin"].includes(m.role));
      const planningRows=rows.filter((m:any)=>m.role==="scheduler"&&(m.enabled_modules||[]).includes("course_planning"));
      const allowedRows=[...adminRows,...planningRows];const districtIds=Array.from(new Set(allowedRows.map((m:any)=>m.district_id)));
      if(!platformAdmin&&!districtIds.length)throw new Error("Course request review requires administrator access or the course-planning permission.");
      let entQuery=db.from("district_module_entitlements").select("district_id").eq("module_key","scheduling").eq("is_enabled",true);
      if(!platformAdmin)entQuery=entQuery.in("district_id",districtIds);
      const {data:entitlements,error:entError}=await entQuery;if(entError)throw new Error("Scheduling module access could not be verified.");
      const enabled=new Set((entitlements||[]).map((e:any)=>e.district_id));
      let schoolQuery=db.from("schools").select("id,district_id,name,school_code").eq("is_active",true).order("name");
      if(!platformAdmin)schoolQuery=schoolQuery.in("district_id",districtIds);
      const {data:schoolRows,error:schoolError}=await schoolQuery;if(schoolError)throw new Error("Authorized campuses could not be loaded.");
      const allowed=(schoolRows||[]).filter((s:School)=>enabled.has(s.district_id)&&(platformAdmin||allowedRows.some((m:any)=>m.district_id===s.district_id&&(m.school_id===null||m.school_id===s.id))));
      if(!allowed.length)throw new Error("No campus with an enabled Scheduling module is assigned to your account.");
      if(active){setSchools(allowed);setSchoolId(allowed[0].id);setUserId(user.id);setPlatformAdmin(Boolean(platformAdmin));setAdminSchoolIds(adminRows.filter((m:any)=>m.school_id).map((m:any)=>m.school_id));setAdminDistrictIds(adminRows.filter((m:any)=>m.school_id===null).map((m:any)=>m.district_id));setAuthorized(true);}
    }catch(e:any){if(active)setError(e?.message||"You are not authorized to review course requests.");}
    finally{if(active)setChecked(true);}
  })();return()=>{active=false;};},[supabase,router]);

  const load=useCallback(async()=>{
    if(!authorized||!schoolId)return;setLoading(true);setError("");setMessage("");
    const {data:win,error:winError}=await db.from("course_selection_windows").select("id,school_id,school_year,title,opens_at,closes_at,is_open,allow_parent_review,elective_choices_allowed").eq("school_id",schoolId).eq("school_year",year).maybeSingle();
    if(winError){setError(winError.message);setLoading(false);return;}
    setWindowRow(win||null);
    setWindowTitle(win?.title||"Course Selection");setElectiveLimit(String(win?.elective_choices_allowed??6));
    setOpensAt(win?.opens_at?new Date(win.opens_at).toISOString().slice(0,16):"");setClosesAt(win?.closes_at?new Date(win.closes_at).toISOString().slice(0,16):"");
    if(!win){setRequests([]);setItems([]);setStudents([]);setCourses([]);setLoading(false);return;}
    const {data:requestRows,error:requestError}=await db.from("student_course_requests").select("id,student_id,status,student_notes,counselor_notes,reviewed_by,reviewed_at,submitted_at,created_at,window_id").eq("window_id",win.id).order("created_at",{ascending:false});
    if(requestError){setError(requestError.message);setLoading(false);return;}
    const requestList=(requestRows||[]) as RequestRow[];setRequests(requestList);
    const requestIds=requestList.map(r=>r.id);const studentIds=Array.from(new Set(requestList.map(r=>r.student_id)));
    if(!requestIds.length){setItems([]);setStudents([]);setCourses([]);setLoading(false);return;}
    const [{data:itemRows,error:itemError},{data:studentRows,error:studentError}]=await Promise.all([
      db.from("student_course_request_items").select("id,request_id,course_offering_id,choice_type,preference_rank").in("request_id",requestIds).order("preference_rank"),
      db.from("students").select("id,name,grade_level").in("id",studentIds)
    ]);
    if(itemError||studentError){setError(itemError?.message||studentError?.message||"Unable to load request details.");setLoading(false);return;}
    const itemList=(itemRows||[]) as RequestItem[];setItems(itemList);setStudents(studentRows||[]);
    const courseIds=Array.from(new Set(itemList.map(i=>i.course_offering_id)));
    if(courseIds.length){const {data:courseRows,error:courseError}=await db.from("course_offerings").select("id,course_name,course_code,department").in("id",courseIds);if(courseError)setError(courseError.message);setCourses(courseRows||[]);}else setCourses([]);
    setLoading(false);
  },[authorized,schoolId,year]);
  useEffect(()=>{load();},[load]);

  const canManageWindow = platformAdmin || schools.some(s=>s.id===schoolId&&(adminSchoolIds.includes(s.id)||adminDistrictIds.includes(s.district_id)));
  const studentName=(id:string)=>students.find(s=>s.id===id)?.name||"Student record unavailable";
  const courseName=(id:string)=>courses.find(c=>c.id===id)?.course_name||"Course unavailable";
  const selected=requests.find(r=>r.id===selectedRequest)||null;
  const selectedItems=items.filter(i=>i.request_id===selectedRequest).sort((a,b)=>a.preference_rank-b.preference_rank);
  const demand=useMemo(()=>{
    const approvedStatuses=new Set(["submitted","under_review","approved","scheduled"]);
    const map=new Map<string,{courseId:string;count:number;required:number;elective:number;alternate:number}>();
    for(const item of items){const req=requests.find(r=>r.id===item.request_id);if(!req||!approvedStatuses.has(req.status))continue;
      const row=map.get(item.course_offering_id)||{courseId:item.course_offering_id,count:0,required:0,elective:0,alternate:0};
      row.count++;if(item.choice_type==="required")row.required++;else if(item.choice_type==="alternate")row.alternate++;else row.elective++;map.set(item.course_offering_id,row);
    }
    return [...map.values()].sort((a,b)=>b.count-a.count);
  },[items,requests]);
  const visible=requests.filter(r=>(filter==="all"||r.status===filter)&&(!search.trim()||(studentName(r.student_id)+" "+r.status).toLowerCase().includes(search.toLowerCase())));

  async function saveWindow(nextOpen:boolean){
    if(!canManageWindow||saving)return;setSaving(true);setError("");setMessage("");
    const payload={school_id:schoolId,school_year:year,title:windowTitle.trim()||"Course Selection",opens_at:opensAt?new Date(opensAt).toISOString():null,closes_at:closesAt?new Date(closesAt).toISOString():null,is_open:nextOpen,allow_parent_review:true,elective_choices_allowed:Math.max(1,Math.min(20,Number(electiveLimit)||6))};
    const {error:saveError}=await db.from("course_selection_windows").upsert(payload,{onConflict:"school_id,school_year"});
    if(saveError)setError(saveError.message);else{setMessage(nextOpen?"Course selection window opened.":"Course selection window settings saved.");await load();}
    setSaving(false);
  }

  async function updateRequest(){
    if(!selected||saving)return;setSaving(true);setError("");setMessage("");
    const {error:updateError}=await db.from("student_course_requests").update({status:reviewStatus,counselor_notes:counselorNotes,reviewed_by:userId,reviewed_at:new Date().toISOString()}).eq("id",selected.id);
    if(updateError)setError(updateError.message);else{setMessage("Student course request updated.");setSelectedRequest("");await load();}
    setSaving(false);
  }

  function exportDemand(){
    const q=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
    const lines=[["Course","Course Code","Department","Total Requests","Required","Elective","Alternate"].map(q).join(","),
      ...demand.map(d=>{const course=courses.find(c=>c.id===d.courseId);return [course?.course_name||"Unknown",course?.course_code||"",course?.department||"",String(d.count),String(d.required),String(d.elective),String(d.alternate)].map(q).join(",");})];
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/csv"}));a.download="elevated-course-demand-"+year+".csv";a.click();URL.revokeObjectURL(a.href);
  }

  if(!checked)return <main style={page}>Checking course request access…</main>;
  if(!authorized)return <main style={page}><h1>Course request access required</h1><p>{error||"Sign in with an authorized district account."}</p></main>;

  return <main style={page}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:18,flexWrap:"wrap"}}>
      <div><small style={{color:"#c4a8df",fontWeight:800,letterSpacing:2}}>ELEVATED · COURSE PLANNING</small><h1 style={{fontSize:38,margin:"8px 0"}}>Student Course Requests</h1><p style={{color:"#c9c1d0",margin:0}}>Open the selection window, review student choices, and turn actual requests into course demand.</p></div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        <label style={label}>Campus<select style={control} value={schoolId} onChange={e=>setSchoolId(e.target.value)}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label style={label}>School year<select style={control} value={year} onChange={e=>setYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
      </div>
    </header>
    {error&&<div role="alert" style={{...panel,borderColor:"#a44b58",color:"#ffe0e0"}}>{error}</div>}
    {message&&<div role="status" style={{...panel,borderColor:"#4f8a68",color:"#d8ffe7"}}>{message}</div>}
    {canManageWindow&&<section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}><div><h2 style={{margin:"0 0 5px",fontSize:19}}>Course selection window</h2><p style={{margin:0,color:"#c9c1d0",fontSize:13}}>Students can submit only while this window is open and within its date range.</p></div><span style={{borderRadius:99,padding:"5px 10px",fontSize:11,fontWeight:900,background:windowRow?.is_open?"#245b43":"#514a5b",color:"#fff"}}>{windowRow?.is_open?"OPEN":"CLOSED"}</span></div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginTop:16}}>
        <label style={label}>Window title<input style={control} value={windowTitle} onChange={e=>setWindowTitle(e.target.value)}/></label>
        <label style={label}>Opens at<input style={control} type="datetime-local" value={opensAt} onChange={e=>setOpensAt(e.target.value)}/></label>
        <label style={label}>Closes at<input style={control} type="datetime-local" value={closesAt} onChange={e=>setClosesAt(e.target.value)}/></label>
        <label style={label}>Elective choices allowed<input style={control} type="number" min="1" max="20" value={electiveLimit} onChange={e=>setElectiveLimit(e.target.value)}/></label>
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:14}}>
        <button style={button} disabled={saving} onClick={()=>saveWindow(true)}>{saving?"Saving…":"Save & Open Window"}</button>
        <button style={{...button,background:"transparent"}} disabled={saving||!windowRow} onClick={()=>saveWindow(false)}>Save Settings / Close Window</button>
      </div>
    </section>}
    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}><div><h2 style={{margin:0,fontSize:19}}>Request overview</h2><p style={{margin:"5px 0 0",color:"#c9c1d0",fontSize:13}}>Individual requests remain attached to the student. Demand totals below exclude drafts.</p></div><button style={button} onClick={()=>load()} disabled={loading}>{loading?"Refreshing…":"Refresh"}</button></div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:10,marginTop:16}}>
        {[["Total",requests.length],["Submitted",requests.filter(r=>r.status==="submitted").length],["Under review",requests.filter(r=>r.status==="under_review").length],["Approved",requests.filter(r=>["approved","scheduled"].includes(r.status)).length]].map(([name,value])=><div key={String(name)} style={{background:"#302d38",border:"1px solid #514a5b",borderRadius:10,padding:13}}><strong style={{fontSize:25,color:"#fff"}}>{value}</strong><div style={{fontSize:12,color:"#c9c1d0"}}>{name}</div></div>)}
      </div>
      {!windowRow&&<p style={{color:"#c9c1d0",marginTop:16}}>No course selection window exists for this campus and school year yet.</p>}
      <div style={{display:"grid",gridTemplateColumns:"minmax(200px,1fr) 180px",gap:10,marginTop:16}}>
        <input style={control} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search student or status…"/>
        <select style={control} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{["draft","submitted","under_review","approved","returned","scheduled"].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select>
      </div>
      <div style={{overflowX:"auto",marginTop:12}}>
        <table style={{width:"100%",borderCollapse:"collapse",minWidth:760,fontSize:13}}><thead><tr style={{background:"#494352",textAlign:"left"}}>{["Student","Grade","Status","Courses","Submitted","Review"].map(h=><th key={h} style={{padding:10,color:"#eee"}}>{h}</th>)}</tr></thead>
          <tbody>{visible.map(r=>{const student=students.find(s=>s.id===r.student_id);const count=items.filter(i=>i.request_id===r.id).length;return <tr key={r.id} style={{borderBottom:"1px solid #514a5b"}}><td style={{padding:10}}>{studentName(r.student_id)}</td><td style={{padding:10}}>{student?.grade_level||"—"}</td><td style={{padding:10}}>{statusLabel(r.status)}</td><td style={{padding:10}}>{count}</td><td style={{padding:10}}>{r.submitted_at?new Date(r.submitted_at).toLocaleDateString():"—"}</td><td style={{padding:10}}><button style={{...button,padding:"6px 10px",fontSize:12}} onClick={()=>{setSelectedRequest(r.id);setReviewStatus(r.status==="submitted"?"under_review":r.status);setCounselorNotes(r.counselor_notes||"");}}>Review</button></td></tr>;})}
          {!visible.length&&<tr><td colSpan={6} style={{padding:22,textAlign:"center",color:"#c9c1d0"}}>{loading?"Loading requests…":"No requests match this filter."}</td></tr>}</tbody>
        </table>
      </div>
    </section>
    {selected&&<section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><div><h2 style={{margin:0,fontSize:19}}>Review: {studentName(selected.student_id)}</h2><p style={{color:"#c9c1d0",margin:"5px 0"}}>Student request details and counselor decision</p></div><button style={{...button,background:"transparent"}} onClick={()=>setSelectedRequest("")}>Close</button></div>
      <div style={{overflowX:"auto",marginTop:12}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr style={{background:"#494352",textAlign:"left"}}>{["Priority","Course","Department","Request type"].map(h=><th key={h} style={{padding:10}}>{h}</th>)}</tr></thead><tbody>{selectedItems.map(i=>{const c=courses.find(course=>course.id===i.course_offering_id);return <tr key={i.id} style={{borderBottom:"1px solid #514a5b"}}><td style={{padding:10}}>{i.preference_rank}</td><td style={{padding:10}}>{courseName(i.course_offering_id)}</td><td style={{padding:10}}>{c?.department||"—"}</td><td style={{padding:10}}>{i.choice_type}</td></tr>;})}</tbody></table></div>
      {selected.student_notes&&<p style={{color:"#e6ddec"}}><strong>Student note:</strong> {selected.student_notes}</p>}
      <div style={{display:"grid",gridTemplateColumns:"minmax(180px,.5fr) minmax(280px,1.5fr)",gap:12,marginTop:16}}>
        <label style={label}>Decision<select style={control} value={reviewStatus} onChange={e=>setReviewStatus(e.target.value)}>{["under_review","approved","returned","scheduled"].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
        <label style={label}>Counselor notes<textarea style={{...control,minHeight:78}} value={counselorNotes} onChange={e=>setCounselorNotes(e.target.value)} placeholder="Document review questions or next steps."/></label>
      </div>
      <button style={{...button,marginTop:12}} onClick={updateRequest} disabled={saving}>{saving?"Saving…":"Save review decision"}</button>
    </section>}
    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h2 style={{margin:0,fontSize:19}}>Course demand from student requests</h2><p style={{color:"#c9c1d0",fontSize:13,margin:"5px 0 0"}}>Counts submitted, under-review, approved, and scheduled requests. Alternate choices are counted separately.</p></div><button style={button} onClick={exportDemand} disabled={!demand.length}>Export demand CSV</button></div>
      <div style={{overflowX:"auto",marginTop:12}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:620,fontSize:13}}><thead><tr style={{background:"#494352",textAlign:"left"}}>{["Course","Code","Department","Total","Required","Elective","Alternate"].map(h=><th key={h} style={{padding:10}}>{h}</th>)}</tr></thead><tbody>{demand.map(d=>{const c=courses.find(x=>x.id===d.courseId);return <tr key={d.courseId} style={{borderBottom:"1px solid #514a5b"}}><td style={{padding:10}}>{c?.course_name||"Course unavailable"}</td><td style={{padding:10}}>{c?.course_code||"—"}</td><td style={{padding:10}}>{c?.department||"—"}</td><td style={{padding:10,fontWeight:800}}>{d.count}</td><td style={{padding:10}}>{d.required}</td><td style={{padding:10}}>{d.elective}</td><td style={{padding:10}}>{d.alternate}</td></tr>;})}
        {!demand.length&&<tr><td colSpan={7} style={{padding:22,textAlign:"center",color:"#c9c1d0"}}>No submitted course demand is available yet.</td></tr>}</tbody></table></div>
      <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:16}}><Link href={"/master-schedule?schoolId="+schoolId+"&schoolYear="+year} style={{color:"#d8c4ed",fontWeight:800}}>Continue to Master Schedule →</Link><Link href="/course-offering" style={{color:"#d8c4ed",fontWeight:800}}>Manage Course Catalog →</Link></div>
    </section>
    <p style={{fontSize:11,color:"#9c93a6",marginTop:20}}>Course requests are student preferences, not guaranteed placements. Demand counts are planning inputs; they do not automatically approve requests or create official schedules.</p>
  </main>;
}
