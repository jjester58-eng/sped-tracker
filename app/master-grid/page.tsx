"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";
import { validateMasterSchedulePlacement } from "@/lib/scheduling/validation";

type School={id:string;district_id:string;name:string;school_code:string|null};
type Teacher={id:string;name:string|null;email:string|null};
type Period={id:string;name:string;sort_order:number|null;start_time:string|null;end_time:string|null};
type Entry={
  id:string;school_id:string;teacher_id:string;class_period_id:string;
  entry_type:"teaching"|"conference"|"plc"|"off";
  course_offering_id:string|null;course_name:string|null;subject:string|null;department:string|null;room:string|null;
  capacity:number|null;school_year:string;is_active:boolean;
};
type CourseOffering={id:string;course_name:string;course_code:string|null;subject:string|null;department:string|null;is_active:boolean};
type EntryPatch=Partial<Pick<Entry,"teacher_id"|"class_period_id"|"course_offering_id"|"course_name"|"subject"|"department"|"room"|"capacity">>;
const years=["2026-27","2027-28","2028-29"];
const page:CSSProperties={maxWidth:1600,margin:"0 auto",padding:"28px 20px 70px",color:"#f5f1f8"};
const panel:CSSProperties={background:"#393541",border:"1px solid #514a5b",borderRadius:13,padding:16,marginTop:16};
const control:CSSProperties={width:"100%",minWidth:100,padding:"8px 9px",border:"1px solid #81768e",borderRadius:7,background:"#fff",color:"#292431",font:"inherit"};
const button:CSSProperties={border:"1px solid #a98acb",borderRadius:8,background:"#8064a8",color:"#fff",padding:"9px 13px",fontWeight:800,cursor:"pointer"};
const label:CSSProperties={display:"grid",gap:5,fontSize:12,fontWeight:800,color:"#ded5e7"};
const periodColor=(name:string)=>/^A Day/i.test(name)?"#294b70":/^B Day/i.test(name)?"#67436e":"#45594b";
const typeLabel=(type:Entry["entry_type"])=>({teaching:"Teaching",conference:"Conference",plc:"PLC",off:"Off period"}[type]);
const subjectFamily=(subject:string|null,department:string|null)=>{
  const value=`${subject||""} ${department||""}`.toLowerCase();
  if(/math|algebra|geometry|calculus|statistics|financial/.test(value))return "math";
  if(/english|ela|reading|writing|language arts/.test(value))return "english";
  if(/science|biology|chemistry|physics|environment/.test(value))return "science";
  if(/history|social studies|geography|government|economics/.test(value))return "social";
  if(/career|technical|cyber|computer|engineering|business|agriculture|health science/.test(value))return "cte";
  if(/art|music|theatre|band|choir|dance/.test(value))return "arts";
  if(/pe|physical education|athletics/.test(value))return "pe";
  if(/spanish|french|language/.test(value))return "language";
  return "other";
};
const subjectColors:Record<string,{background:string;border:string;color:string}>={
  math:{background:"#f9dddd",border:"#d88b8b",color:"#762727"},
  english:{background:"#dce9fb",border:"#8eafd9",color:"#254a7a"},
  science:{background:"#dcefe1",border:"#8fbd9b",color:"#245b35"},
  social:{background:"#f7ead1",border:"#d5b477",color:"#704817"},
  cte:{background:"#e9ddf7",border:"#b69bd6",color:"#57377f"},
  arts:{background:"#f6dfea",border:"#d49ab8",color:"#783453"},
  pe:{background:"#d8eeec",border:"#8abdb7",color:"#205b56"},
  language:{background:"#e1e6f5",border:"#a6b2d7",color:"#3e4f7f"},
  other:{background:"#e8e7e9",border:"#b7b4ba",color:"#4c4950"}
};

function MasterGridContent(){
  const supabase=useSupabase();const router=useRouter();const searchParams=useSearchParams();const db=supabase as any;
  const [schools,setSchools]=useState<School[]>([]);
  const [schoolId,setSchoolId]=useState(searchParams.get("schoolId")||"");
  const [year,setYear]=useState(searchParams.get("schoolYear")||"2026-27");
  const [teachers,setTeachers]=useState<Teacher[]>([]);const [periods,setPeriods]=useState<Period[]>([]);const [courseOfferings,setCourseOfferings]=useState<CourseOffering[]>([]);
  const [originalEntries,setOriginalEntries]=useState<Entry[]>([]);const [draftEntries,setDraftEntries]=useState<Entry[]>([]);
  const [removedIds,setRemovedIds]=useState<string[]>([]);
  const [authorized,setAuthorized]=useState(false);const [checked,setChecked]=useState(false);
  const [loading,setLoading]=useState(false);const [saving,setSaving]=useState(false);
  const [mode,setMode]=useState<"view"|"edit">("view");const [search,setSearch]=useState("");
  const [selectedId,setSelectedId]=useState("");const [draggedId,setDraggedId]=useState("");
  const [message,setMessage]=useState("");const [error,setError]=useState("");
  const [addOpen,setAddOpen]=useState(false);
  const [newTeacher,setNewTeacher]=useState("");const [newPeriod,setNewPeriod]=useState("");
  const [newOfferingId,setNewOfferingId]=useState("");const [newRoom,setNewRoom]=useState("");const [newCapacity,setNewCapacity]=useState("28");

  useEffect(()=>{let active=true;(async()=>{
    try{
      const {data:{user},error:userError}=await supabase.auth.getUser();if(userError||!user){router.replace("/admin/login");return;}
      const [{data:platformAdmin,error:platformError},{data:memberships,error:membershipError}]=await Promise.all([
        db.rpc("is_platform_admin"),db.from("user_memberships").select("district_id,school_id,role").eq("user_id",user.id).eq("is_active",true)
      ]);
      if(platformError||membershipError)throw new Error("Master schedule permissions could not be verified.");
      const adminRows=(memberships||[]).filter((m:any)=>["district_admin","school_admin"].includes(m.role));
      const districtIds=Array.from(new Set(adminRows.map((m:any)=>m.district_id)));
      if(!platformAdmin&&!districtIds.length)throw new Error("Master schedule access requires district or campus administrator access.");
      let entQuery=db.from("district_module_entitlements").select("district_id").eq("module_key","scheduling").eq("is_enabled",true);
      if(!platformAdmin)entQuery=entQuery.in("district_id",districtIds);
      const {data:entitlements,error:entError}=await entQuery;if(entError)throw new Error("Scheduling module access could not be verified.");
      const enabled=new Set((entitlements||[]).map((e:any)=>e.district_id));
      let schoolQuery=db.from("schools").select("id,district_id,name,school_code").eq("is_active",true).order("name");
      if(!platformAdmin)schoolQuery=schoolQuery.in("district_id",districtIds);
      const {data:schoolRows,error:schoolError}=await schoolQuery;if(schoolError)throw new Error("Authorized campuses could not be loaded.");
      const allowed:School[] = ((schoolRows||[]) as School[]).filter((s:School)=>enabled.has(s.district_id)&&(platformAdmin||adminRows.some((m:any)=>m.district_id===s.district_id&&(m.school_id===null||m.school_id===s.id))));
      if(!allowed.length)throw new Error("No campus with an enabled Scheduling module is assigned to your account.");
      const requested=allowed.find(s=>s.id===searchParams.get("schoolId"));
      if(active){setSchools(allowed);setSchoolId(requested?.id||allowed[0].id);setAuthorized(true);}
    }catch(e:any){if(active)setError(e?.message||"You are not authorized to edit this schedule.");}
    finally{if(active)setChecked(true);}
  })();return()=>{active=false;};},[supabase,router]);

  const load=useCallback(async()=>{
    if(!authorized||!schoolId)return;
    setLoading(true);setError("");setMessage("");
    const [tr,pr,er,cr]=await Promise.all([
      db.from("teachers").select("id,name,email").eq("school_id",schoolId).eq("is_active",true).order("name"),
      db.from("class_periods").select("id,name,sort_order,start_time,end_time").eq("school_id",schoolId).eq("is_active",true).order("sort_order"),
      db.from("master_schedule_entries").select("id,school_id,teacher_id,class_period_id,entry_type,course_offering_id,course_name,subject,department,room,capacity,school_year,is_active").eq("school_id",schoolId).eq("school_year",year).eq("is_active",true),
      db.from("course_offerings").select("id,course_name,course_code,subject,department,is_active").eq("school_id",schoolId).eq("school_year",year).order("department").order("course_name"),
    ]);
    const failure=tr.error||pr.error||er.error||cr.error;
    if(failure)setError(failure.message||"Unable to load the master schedule.");
    const entries=(er.data||[]) as Entry[];
    setTeachers(tr.data||[]);setPeriods(pr.data||[]);setCourseOfferings((cr.data||[]) as CourseOffering[]);setOriginalEntries(entries);setDraftEntries(entries.map(e=>({...e})));
    setRemovedIds([]);setSelectedId("");setDraggedId("");setLoading(false);
  },[authorized,schoolId,year]);
  useEffect(()=>{load();},[load]);

  useEffect(()=>{setNewTeacher("");setNewPeriod("");setNewOfferingId("");setSelectedId("");setDraggedId("");},[schoolId,year]);

  const selectedSchool=schools.find(s=>s.id===schoolId);
  const isABCampus=/^(WHS|NGC)$/i.test((selectedSchool?.school_code||"").trim())||/\b(WHS|NGC)\b/i.test(selectedSchool?.name||"");
  const hasABPeriods=periods.filter(p=>/^(A Day|B Day|Daily)\s*[-:·]/i.test(p.name)).length>=8;
  const gridPeriods=isABCampus&&hasABPeriods?periods.filter(p=>/^(A Day|B Day|Daily)\s*[-:·]/i.test(p.name)):periods;
  const periodName=(id:string)=>periods.find(p=>p.id===id)?.name||"Unknown period";
  const teacherName=(id:string)=>teachers.find(t=>t.id===id)?.name||"Unassigned";
  const activeDraft=draftEntries.filter(e=>!removedIds.includes(e.id)&&e.is_active);
  const dirty=removedIds.length>0||draftEntries.some(e=>e.id.startsWith("draft-")||JSON.stringify(e)!==JSON.stringify(originalEntries.find(o=>o.id===e.id)));
  const visibleTeachers=teachers.filter(t=>!search.trim()||(t.name||"").toLowerCase().includes(search.toLowerCase())||activeDraft.some(e=>e.teacher_id===t.id&&[e.course_name,e.room,e.department].join(" ").toLowerCase().includes(search.toLowerCase())));
  const cellEntries=(teacherId:string,periodId:string)=>activeDraft.filter(e=>e.teacher_id===teacherId&&e.class_period_id===periodId);
  const selectedEntry=activeDraft.find(e=>e.id===selectedId)||null;

  function validationIssues(candidate:Entry,ignoreId?:string){
    return validateMasterSchedulePlacement({
      id:candidate.id,teacher_id:candidate.teacher_id,class_period_id:candidate.class_period_id,
      period_name:periodName(candidate.class_period_id),room:candidate.room,entry_type:candidate.entry_type
    },activeDraft.map(e=>({...e,period_name:periodName(e.class_period_id)})),ignoreId);
  }

  function updateEntry(id:string,patch:EntryPatch){
    const current=activeDraft.find(e=>e.id===id);if(!current)return;
    const candidate={...current,...patch};
    const issues=validationIssues(candidate,id);
    if(issues.length){setError(issues.map(i=>i.message).join(" "));return;}
    setError("");setMessage("");
    setDraftEntries(rows=>rows.map(e=>e.id===id?candidate:e));
  }

  function moveEntry(entryId:string,destinationTeacher:string,destinationPeriod:string){
    const entry=activeDraft.find(e=>e.id===entryId);if(!entry)return;
    if(entry.teacher_id===destinationTeacher&&entry.class_period_id===destinationPeriod)return;
    const candidate={...entry,teacher_id:destinationTeacher,class_period_id:destinationPeriod};
    const issues=validationIssues(candidate,entryId);
    if(issues.length){setError("Move blocked: "+issues.map(i=>i.message).join(" "));return;}
    setDraftEntries(rows=>rows.map(e=>e.id===entryId?candidate:e));
    setSelectedId(entryId);setDraggedId("");setError("");setMessage("Draft move ready. Select Save Changes to write it to the campus schedule.");
  }

  function addDraftSection(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const offering=courseOfferings.find(item=>item.id===newOfferingId&&item.is_active);
    if(!newTeacher||!newPeriod||!offering||!newRoom.trim()){setError("Choose a teacher, period, active course offering, and room.");return;}
    const candidate:Entry={id:"draft-"+Date.now(),school_id:schoolId,teacher_id:newTeacher,class_period_id:newPeriod,entry_type:"teaching",course_offering_id:offering.id,course_name:offering.course_name,subject:offering.subject||offering.department,department:offering.department,room:newRoom.trim(),capacity:Math.max(1,Math.min(60,Number(newCapacity)||28)),school_year:year,is_active:true};
    const issues=validationIssues(candidate);
    if(issues.length){setError(issues.map(i=>i.message).join(" "));return;}
    setDraftEntries(rows=>[...rows,candidate]);setSelectedId(candidate.id);setAddOpen(false);
    setNewOfferingId("");setNewRoom("");setMessage("New section linked to the course catalog and added to the draft grid. Save Changes to write it to the database.");
  }

  function removeDraftEntry(id:string){
    const entry=activeDraft.find(e=>e.id===id);if(!entry)return;
    if(entry.id.startsWith("draft-"))setDraftEntries(rows=>rows.filter(e=>e.id!==id));
    else setRemovedIds(ids=>[...ids,id]);
    setSelectedId("");setMessage("Section removed from the draft. Save Changes to deactivate it.");
  }

  function validateAll(){
    const issues:string[]=[];
    for(const entry of activeDraft){
      const conflicts=validationIssues(entry,entry.id);
      if(conflicts.length)issues.push((entry.course_name||typeLabel(entry.entry_type))+": "+conflicts.map(i=>i.message).join(" "));
      if(entry.entry_type==="teaching"&&(!entry.course_name?.trim()||!entry.room?.trim()))issues.push("Teaching sections need a course name and room.");
      if(entry.entry_type==="teaching"&&(!entry.course_offering_id||!courseOfferings.some(course=>course.id===entry.course_offering_id)))issues.push((entry.course_name||"Teaching section")+" must be linked to a course offering in this campus and school year.");
    }
    return issues;
  }

  async function saveDraft(){
    if(!dirty||saving)return;
    const issues=validateAll();
    if(issues.length){setError(issues.join(" "));return;}
    setSaving(true);setError("");setMessage("");
    try{
      for(const id of removedIds){
        const {error:removeError}=await db.from("master_schedule_entries").update({is_active:false}).eq("id",id).eq("school_id",schoolId).eq("school_year",year).select("id").single();
        if(removeError)throw removeError;
      }
      for(const entry of activeDraft){
        if(entry.id.startsWith("draft-")){
          const {error:insertError}=await db.from("master_schedule_entries").insert({
            school_id:schoolId,teacher_id:entry.teacher_id,class_period_id:entry.class_period_id,entry_type:entry.entry_type,
            course_offering_id:entry.course_offering_id,course_name:entry.course_name,subject:entry.subject,department:entry.department,room:entry.room,capacity:entry.capacity,
            school_year:year,is_active:true
          });
          if(insertError)throw insertError;
        }else{
          const original=originalEntries.find(o=>o.id===entry.id);
          if(!original||JSON.stringify(original)===JSON.stringify(entry))continue;
          const {error:updateError}=await db.from("master_schedule_entries").update({
            teacher_id:entry.teacher_id,class_period_id:entry.class_period_id,entry_type:entry.entry_type,
            course_offering_id:entry.course_offering_id,course_name:entry.course_name,subject:entry.subject,department:entry.department,room:entry.room,capacity:entry.capacity
          }).eq("id",entry.id).eq("school_id",schoolId).eq("school_year",year).select("id").single();
          if(updateError)throw updateError;
        }
      }
      await load();setMessage("Schedule changes saved. The grid is now showing the saved campus schedule.");
    }catch(saveError:any){const failureMessage=saveError?.message||"A schedule change could not be saved. Refresh to reconcile the saved records.";await load();setError(failureMessage);}
    finally{setSaving(false);}
  }

  function discardDraft(){
    if(!dirty||window.confirm("Discard all unsaved master schedule changes?")){setDraftEntries(originalEntries.map(e=>({...e})));setRemovedIds([]);setSelectedId("");setError("");setMessage("Unsaved changes discarded.");}
  }

  if(!checked)return <main style={page}>Checking administrator access…</main>;
  if(!authorized)return <main style={page}><h1>Master schedule access required</h1><p>{error||"Sign in with an authorized district or campus administrator account."}</p><Link href="/admin/login">Go to login</Link></main>;

  return <main style={page}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:18,flexWrap:"wrap"}}>
      <div><small style={{color:"#c4a8df",fontWeight:800,letterSpacing:2}}>ELEVATED · MASTER SCHEDULE</small><h1 style={{fontSize:38,margin:"8px 0"}}>Master Schedule Grid</h1><p style={{color:"#c9c1d0",margin:0}}>One campus schedule with a read-only view and a separate editable sheet.</p></div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        <label style={label}>Campus<select style={control} value={schoolId} onChange={e=>{if(dirty&&!window.confirm("Discard unsaved changes and switch campus?"))return;setSchoolId(e.target.value);}}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label style={label}>School year<select style={control} value={year} onChange={e=>{if(dirty&&!window.confirm("Discard unsaved changes and switch school year?"))return;setYear(e.target.value);}}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
      </div>
    </header>
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginTop:18}}>
      <button style={{...button,background:mode==="view"?"#5c4775":"#514a5b"}} onClick={()=>setMode("view")}>Read-only view</button>
      <button style={{...button,background:mode==="edit"?"#5c4775":"#514a5b"}} onClick={()=>setMode("edit")}>Editable sheet</button>
      <span style={{marginLeft:"auto",color:"#c9c1d0",fontSize:12}}>{selectedSchool?.name||"Campus"} · {year} · {activeDraft.length} active entries</span>
    </div>
    {error&&<div role="alert" style={{...panel,borderColor:"#a44b58",color:"#ffe0e0"}}>{error}</div>}
    {message&&<div role="status" style={{...panel,borderColor:"#4f8a68",color:"#d8ffe7"}}>{message}</div>}
    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
        <div><h2 style={{margin:0,fontSize:19}}>{mode==="view"?"Read-only master schedule":"Editable schedule sheet"}</h2><p style={{margin:"5px 0 0",fontSize:12,color:"#c9c1d0"}}>{mode==="view"?"Inspect assignments by teacher and period. No changes can be made in this view.":"Drag a section card to another teacher/period cell. Conflicts are checked before a move is accepted."}</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <input style={{...control,width:240}} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search teacher, course, room…"/>
          <button style={{...button,background:"transparent"}} onClick={load} disabled={loading}>{loading?"Loading…":"Refresh"}</button>
          {mode==="edit"&&<><button style={{...button,background:"transparent"}} onClick={discardDraft} disabled={!dirty||saving}>Discard</button><button style={{...button,background:"#397453"}} onClick={saveDraft} disabled={!dirty||saving}>{saving?"Saving…":"Save Changes"}</button><button style={button} onClick={()=>setAddOpen(v=>!v)}>＋ Add Section</button></>}
        </div>
      </div>
      <div aria-label="Subject color legend" style={{display:"flex",gap:7,flexWrap:"wrap",alignItems:"center",marginTop:14,fontSize:11,color:"#ded5e7"}}>
        <strong style={{marginRight:3}}>Subject colors:</strong>
        {([{key:"math",label:"Math"},{key:"english",label:"English / ELA"},{key:"science",label:"Science"},{key:"social",label:"Social Studies"},{key:"cte",label:"CTE"},{key:"arts",label:"Fine Arts"},{key:"pe",label:"PE"},{key:"language",label:"Languages"},{key:"other",label:"Other / non-teaching"}] as const).map(item=><span key={item.key} style={{display:"inline-flex",padding:"4px 8px",borderRadius:999,background:subjectColors[item.key].background,color:subjectColors[item.key].color,border:"1px solid "+subjectColors[item.key].border,fontWeight:800}}>{item.label}</span>)}
      </div>
      {isABCampus&&!hasABPeriods&&<p style={{margin:"12px 0 0",padding:10,borderRadius:8,background:"#55442f",color:"#ffe4b8",fontSize:12}}>A/B periods are not fully configured for this campus yet. The grid is showing the current period records as stored.</p>}
      <div style={{overflowX:"auto",marginTop:16,border:"1px solid #5a5263",borderRadius:10}}>
        <table style={{width:"100%",minWidth:Math.max(980,gridPeriods.length*180+220),borderCollapse:"collapse",fontSize:12}}>
          <thead><tr style={{background:"#494352",textAlign:"left"}}><th style={{padding:11,minWidth:180,position:"sticky",left:0,zIndex:2,background:"#494352"}}>Teacher</th>
            {gridPeriods.map(p=><th key={p.id} style={{padding:10,minWidth:170,verticalAlign:"top",background:periodColor(p.name)}}><strong style={{display:"block",color:"#fff"}}>{p.name}</strong><small style={{color:"#e5ddec"}}>{p.start_time&&p.end_time?p.start_time+"–"+p.end_time:"Schedule period"}</small></th>)}
          </tr></thead>
          <tbody>{visibleTeachers.map(teacher=><tr key={teacher.id}>
            <th style={{padding:10,textAlign:"left",verticalAlign:"top",background:"#302d38",borderBottom:"1px solid #514a5b",position:"sticky",left:0,zIndex:1}}><strong style={{color:"#fff"}}>{teacher.name||"Unnamed teacher"}</strong><div style={{color:"#bdb4c8",fontSize:10,marginTop:3}}>{activeDraft.filter(e=>e.teacher_id===teacher.id&&e.entry_type==="teaching").length} teaching sections</div></th>
            {gridPeriods.map(period=>{
              const cell=cellEntries(teacher.id,period.id);
              return <td key={period.id} onDragOver={event=>{if(mode==="edit")event.preventDefault();}} onDrop={event=>{if(mode!=="edit")return;event.preventDefault();const id=event.dataTransfer.getData("text/plain")||draggedId;if(id)moveEntry(id,teacher.id,period.id);}}
                style={{padding:7,verticalAlign:"top",height:112,minWidth:170,background:mode==="edit"?"#332f3b":"#393541",borderBottom:"1px solid #514a5b",borderLeft:"1px solid #514a5b",outline:mode==="edit"?"1px dashed #746980":"none"}}>
                {cell.map(entry=><div key={entry.id} draggable={mode==="edit"} onDragStart={event=>{setDraggedId(entry.id);event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",entry.id);}} onDragEnd={()=>setDraggedId("")} onClick={()=>mode==="edit"&&setSelectedId(entry.id)}
                  style={{padding:8,marginBottom:6,borderRadius:8,border:"1px solid "+(selectedId===entry.id?"#6d4a91":subjectColors[entry.entry_type==="teaching"?subjectFamily(entry.subject,entry.department):"other"].border),background:selectedId===entry.id?"#e8d9f5":subjectColors[entry.entry_type==="teaching"?subjectFamily(entry.subject,entry.department):"other"].background,color:subjectColors[entry.entry_type==="teaching"?subjectFamily(entry.subject,entry.department):"other"].color,cursor:mode==="edit"?"grab":"default",opacity:removedIds.includes(entry.id)?.35:1}}>
                  <strong style={{display:"block",color:"#fff",fontSize:12}}>{entry.course_name||typeLabel(entry.entry_type)}</strong>
                  {entry.course_offering_id&&courseOfferings.find(course=>course.id===entry.course_offering_id)?.course_code&&<span style={{display:"block",color:"#d6c3e8",fontSize:10}}>{courseOfferings.find(course=>course.id===entry.course_offering_id)?.course_code}</span>}
                  <span style={{display:"block",color:"#e4dce9",fontSize:10,marginTop:3}}>{entry.room||typeLabel(entry.entry_type)}{entry.capacity?" · "+entry.capacity+" seats":""}</span>
                  {entry.department&&<span style={{display:"block",color:"#c9c1d0",fontSize:10}}>{entry.department}</span>}
                  {mode==="edit"&&<small style={{display:"block",color:"#d6c3e8",marginTop:4}}>Drag to move · click to edit</small>}
                </div>)}
                {!cell.length&&mode==="edit"&&<div style={{color:"#7f768a",fontSize:11,textAlign:"center",paddingTop:22}}>Drop section here</div>}
              </td>;
            })}
          </tr>)}
          {!visibleTeachers.length&&<tr><td colSpan={gridPeriods.length+1} style={{padding:24,textAlign:"center",color:"#c9c1d0"}}>{loading?"Loading schedule…":"No teachers match this search."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p style={{color:"#a99fb3",fontSize:11,margin:"12px 0 0"}}>Teaching sections are linked to the campus/year Course Offering catalog. Existing legacy sections must be linked before they can be saved again. This grid does not publish to Skyward.</p>
    </section>
    {mode==="edit"&&selectedEntry&&<section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><div><h2 style={{margin:0,fontSize:18}}>Edit selected section</h2><p style={{margin:"4px 0 0",fontSize:12,color:"#c9c1d0"}}>Changes remain in this browser draft until Save Changes is selected.</p></div><button style={{...button,background:"transparent"}} onClick={()=>setSelectedId("")}>Close</button></div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:12,marginTop:14}}>
        <label style={label}>Teacher<select style={control} value={selectedEntry.teacher_id} onChange={e=>updateEntry(selectedEntry.id,{teacher_id:e.target.value})}>{teachers.map(t=><option key={t.id} value={t.id}>{t.name||"Unnamed teacher"}</option>)}</select></label>
        <label style={label}>Period<select style={control} value={selectedEntry.class_period_id} onChange={e=>updateEntry(selectedEntry.id,{class_period_id:e.target.value})}>{gridPeriods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {selectedEntry.entry_type==="teaching"?<><label style={label}>Course Offering<select style={control} value={selectedEntry.course_offering_id||""} onChange={e=>{const value=e.target.value;const offering=courseOfferings.find(course=>course.id===value);updateEntry(selectedEntry.id,{course_offering_id:value||null,...(offering?{course_name:offering.course_name,subject:offering.subject||offering.department,department:offering.department}:{})});}}><option value="">Select catalog course to link…</option>{courseOfferings.map(course=><option key={course.id} value={course.id}>{course.course_code?course.course_code+" · ":""}{course.course_name}{!course.is_active?" (inactive)":""}</option>)}</select></label><div style={{...label,alignContent:"center"}}><span>Catalog details</span><span style={{fontWeight:500,color:"#c9c1d0"}}>{selectedEntry.course_name||"No course selected"}{selectedEntry.department?" · "+selectedEntry.department:""}</span></div></>:<label style={label}>Activity<input style={control} value={selectedEntry.course_name||""} onChange={e=>updateEntry(selectedEntry.id,{course_name:e.target.value})}/></label>}
        <label style={label}>Room<input style={control} value={selectedEntry.room||""} onChange={e=>updateEntry(selectedEntry.id,{room:e.target.value})}/></label>
        <label style={label}>Capacity<input style={control} type="number" min="1" max="60" value={selectedEntry.capacity??28} onChange={e=>updateEntry(selectedEntry.id,{capacity:Math.max(1,Math.min(60,Number(e.target.value)||1))})}/></label>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginTop:14}}><span style={{fontSize:11,color:"#c9c1d0"}}>{selectedEntry.id.startsWith("draft-")?"New unsaved section":"Existing saved section"}</span><button style={{...button,background:"#713f48"}} onClick={()=>removeDraftEntry(selectedEntry.id)}>Remove from draft</button></div>
    </section>}
    {mode==="edit"&&addOpen&&<section style={panel}>
      <h2 style={{margin:"0 0 12px",fontSize:18}}>Add a teaching section</h2>
      {!courseOfferings.some(course=>course.is_active)&&<p style={{color:"#ffe4b8",fontSize:12}}>No active offerings exist for this campus and year. Add courses in <a href="/course-offering" style={{color:"#d6c3e8"}}>Course Offering</a> first.</p>}
      <form onSubmit={addDraftSection} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:12,alignItems:"end"}}>
        <label style={label}>Teacher<select required style={control} value={newTeacher} onChange={e=>setNewTeacher(e.target.value)}><option value="">Choose teacher</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.name||"Unnamed teacher"}</option>)}</select></label>
        <label style={label}>Period<select required style={control} value={newPeriod} onChange={e=>setNewPeriod(e.target.value)}><option value="">Choose period</option>{gridPeriods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label style={label}>Course Offering<select required style={control} value={newOfferingId} onChange={e=>setNewOfferingId(e.target.value)}><option value="">Choose catalog course</option>{courseOfferings.filter(course=>course.is_active).map(course=><option key={course.id} value={course.id}>{course.course_code?course.course_code+" · ":""}{course.course_name}</option>)}</select></label>
        <label style={label}>Room<input required style={control} value={newRoom} onChange={e=>setNewRoom(e.target.value)}/></label>
        <label style={label}>Capacity<input style={control} type="number" min="1" max="60" value={newCapacity} onChange={e=>setNewCapacity(e.target.value)}/></label>
        <button style={button} type="submit">Add to draft</button>
      </form>
    </section>}
    <footer style={{marginTop:26,paddingTop:14,borderTop:"1px solid #514a5b",fontSize:10,color:"#a99fb3",letterSpacing:1}}>ELEVATED · MASTER SCHEDULE · {year} · <Link href="/master-grid-legacy" style={{color:"#c9b3df"}}>Legacy browser grid (recovery only)</Link></footer>
  </main>;
}

export default function MasterGridPage(){
  return <Suspense fallback={<main style={page}>Loading master schedule…</main>}><MasterGridContent /></Suspense>;
}
