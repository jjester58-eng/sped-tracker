"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";
import CsvDataTools from "../components/CsvDataTools";

type School = { id: string; district_id: string; name: string; school_code: string | null };
type Course = {
  id?: string;
  draftKey: string;
  school_id: string;
  school_year: string;
  category: string;
  department: string;
  course_name: string;
  course_code: string;
  credit: string;
  grade_levels: string[];
  prerequisites: string;
  period_rule: string;
  schedule_model: string;
  campus_label: string;
  inclusion_eligible: boolean;
  max_sped: string;
  custom_sections: string;
  section_label: string;
  subject: string;
  is_active: boolean;
};

const years = ["2026-27", "2027-28", "2028-29"];
const headers = ["Category","Department","Course Name","Course Code","Credits","Grade Levels","Prerequisite","Period / Block Rule","Block Structure / Schedule Model","Campus / Location","Inclusion Eligible?","Max SPED / Incl","Custom Sections (Override)","Specific Section Label / Paired Sem Courses"];
const fields: (keyof Course)[] = ["category","department","course_name","course_code","credit","grade_levels","prerequisites","period_rule","schedule_model","campus_label","inclusion_eligible","max_sped","custom_sections","section_label"];
const labelByField: Record<string,string> = {
  category:"Category", department:"Department", course_name:"Course Name", course_code:"Course Code", credit:"Credits",
  grade_levels:"Grade Levels", prerequisites:"Prerequisite", period_rule:"Period / Block Rule",
  schedule_model:"Block Structure / Schedule Model", campus_label:"Campus / Location",
  inclusion_eligible:"Inclusion Eligible?", max_sped:"Max SPED / Incl",
  custom_sections:"Custom Sections (Override)", section_label:"Specific Section Label / Paired Sem Courses"
};
const fresh = (schoolId: string, year: string): Course => ({
  draftKey: "draft-" + Math.random().toString(36).slice(2),
  school_id: schoolId, school_year: year, category:"Course Offering", department:"",
  course_name:"", course_code:"", credit:"1", grade_levels:["9","10","11","12"],
  prerequisites:"", period_rule:"Any Period", schedule_model:"Single Period",
  campus_label:"", inclusion_eligible:false, max_sped:"8", custom_sections:"",
  section_label:"", subject:"", is_active:true,
});
const shell: React.CSSProperties = { maxWidth: 1440, margin:"0 auto", padding:"30px 22px 64px", color:"#f5f1f8" };
const control: React.CSSProperties = { width:"100%", minWidth:115, padding:"9px 10px", border:"1px solid #81768e", borderRadius:6, background:"#fff", color:"#292431", font:"inherit" };
const button: React.CSSProperties = { border:"1px solid #a98acb", borderRadius:8, background:"#8064a8", color:"#fff", padding:"10px 14px", fontWeight:800, cursor:"pointer" };

export default function CourseOfferingPage() {
  const supabase = useSupabase();
  const router = useRouter();
  const db = supabase as any;
  const [schools,setSchools] = useState<School[]>([]);
  const [schoolId,setSchoolId] = useState("");
  const [year,setYear] = useState("2026-27");
  const [rows,setRows] = useState<Course[]>([]);
  const [search,setSearch] = useState("");
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [authorized,setAuthorized] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [ready,setReady] = useState(false);
  const [userId,setUserId] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data:{user}, error:userError } = await supabase.auth.getUser();
        if (userError || !user) { router.replace("/admin/login"); return; }
        const [{data:platformAdmin,error:platformError},{data:memberships,error:membershipError}] = await Promise.all([
          db.rpc("is_platform_admin"),
          db.from("user_memberships").select("district_id,school_id,role").eq("user_id",user.id).eq("is_active",true),
        ]);
        if (platformError || membershipError) throw new Error("Course catalog permissions could not be verified.");
        const adminRows = (memberships || []).filter((m:any)=>["district_admin","school_admin"].includes(m.role));
        const districtIds = Array.from(new Set(adminRows.map((m:any)=>m.district_id)));
        if (!platformAdmin && !districtIds.length) throw new Error("Course catalog editing requires district or campus administrator access.");
        let entQuery = db.from("district_module_entitlements").select("district_id").eq("module_key","scheduling").eq("is_enabled",true);
        if (!platformAdmin) entQuery = entQuery.in("district_id",districtIds);
        const {data:entitlements,error:entError} = await entQuery;
        if (entError) throw new Error("Scheduling module access could not be verified.");
        const enabled = new Set((entitlements || []).map((e:any)=>e.district_id));
        let schoolQuery = db.from("schools").select("id,district_id,name,school_code").eq("is_active",true).order("name");
        if (!platformAdmin) schoolQuery = schoolQuery.in("district_id",districtIds);
        const {data:schoolRows,error:schoolError} = await schoolQuery;
        if (schoolError) throw new Error("Authorized campuses could not be loaded.");
        const allowed = (schoolRows || []).filter((s:School)=>enabled.has(s.district_id) && (platformAdmin || adminRows.some((m:any)=>m.district_id===s.district_id && (m.school_id===null || m.school_id===s.id))));
        if (!allowed.length) throw new Error("No campus with an enabled Scheduling module is assigned to your account.");
        if (active) { setSchools(allowed); setSchoolId(allowed[0].id); setUserId(user.id); setAuthorized(true); }
      } catch (e:any) { if(active) setError(e?.message || "You are not authorized to edit the course catalog."); }
      finally { if(active) { setReady(true); setLoading(false); } }
    })();
    return () => { active = false; };
  },[supabase,router]);

  const load = useCallback(async () => {
    if (!authorized || !schoolId) return;
    setLoading(true); setError(""); setMessage("");
    const {data,error:loadError} = await db.from("course_offerings")
      .select("id,school_id,school_year,category,department,course_name,course_code,credit,grade_levels,prerequisites,period_rule,schedule_model,campus_label,inclusion_eligible,max_sped,custom_sections,section_label,subject,is_active")
      .eq("school_id",schoolId).eq("school_year",year).order("department").order("course_name");
    if(loadError) setError(loadError.message || "Unable to load the course catalog.");
    setRows((data || []).map((r:any)=>({...r,draftKey:r.id,credit:r.credit==null?"":String(r.credit),grade_levels:Array.isArray(r.grade_levels)?r.grade_levels:[],max_sped:r.max_sped==null?"":String(r.max_sped),custom_sections:r.custom_sections||""})));
    setLoading(false);
  },[authorized,schoolId,year]);
  useEffect(()=>{load();},[load]);

  const shown = useMemo(()=>rows.filter(r=>(r.department+" "+r.course_name+" "+r.course_code+" "+r.category).toLowerCase().includes(search.toLowerCase())),[rows,search]);
  const update = (key:string,field:keyof Course,value:any)=>setRows(current=>current.map(r=>r.draftKey===key?{...r,[field]:value}:r));
  const add = ()=>setRows(current=>[...current,fresh(schoolId,year)]);

  async function saveCatalog() {
    if (!schoolId || saving) return;
    const invalid = rows.find(r=>!r.course_name.trim());
    if(invalid) { setError("Every course needs a course name before the catalog can be saved."); return; }
    setSaving(true); setError(""); setMessage("");
    const payload = rows.map(({draftKey,...r})=>({
      ...r, school_id:schoolId, school_year:year, course_name:r.course_name.trim(),
      subject:r.subject || r.department || null,
      credit:r.credit.trim()?Number(r.credit):null,
      max_sped:r.max_sped.trim()?Number(r.max_sped):null,
      grade_levels:r.grade_levels,
    }));
    const {error:saveError} = await db.from("course_offerings").upsert(payload,{onConflict:"id"});
    if(saveError) setError(saveError.message || "The course catalog could not be saved.");
    else { setMessage("Course catalog saved to the selected campus and school year."); await load(); }
    setSaving(false);
  }

  async function removeCourse(row:Course) {
    if(row.id) {
      if(!window.confirm("Remove this course offering from the selected school year? Student requests already using it may prevent deletion.")) return;
      const {error:deleteError} = await db.from("course_offerings").delete().eq("id",row.id).eq("school_id",schoolId).eq("school_year",year);
      if(deleteError) { setError(deleteError.message); return; }
    }
    setRows(current=>current.filter(r=>r.draftKey!==row.draftKey));
  }

  function importRows(records:Record<string,string>[],mode:"append"|"replace") {
    const imported = records.map(record=>{
      const row=fresh(schoolId,year);
      row.category=record["Category"]||"Course Offering"; row.department=record["Department"]||"";
      row.course_name=record["Course Name"]||""; row.course_code=record["Course Code"]||"";
      row.credit=record["Credits"]||"1"; row.grade_levels=(record["Grade Levels"]||"9,10,11,12").split(/[;,|]/).map(v=>v.trim()).filter(Boolean);
      row.prerequisites=record["Prerequisite"]||""; row.period_rule=record["Period / Block Rule"]||"Any Period";
      row.schedule_model=record["Block Structure / Schedule Model"]||"Single Period";
      row.campus_label=record["Campus / Location"]||schools.find(s=>s.id===schoolId)?.name||"";
      row.inclusion_eligible=/^(yes|true|1)$/i.test(record["Inclusion Eligible?"]||"");
      row.max_sped=record["Max SPED / Incl"]||"8"; row.custom_sections=record["Custom Sections (Override)"]||"";
      row.section_label=record["Specific Section Label / Paired Sem Courses"]||""; row.subject=row.department;
      return row;
    }).filter(r=>r.course_name.trim());
    setRows(current=>mode==="append"?[...current,...imported]:imported);
    setMessage(imported.length+" course offerings imported into the editor. Select Save Catalog to persist them.");
  }

  function exportCsv() {
    const q=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
    const lines=[headers.map(q).join(","),...rows.map(r=>[
      r.category,r.department,r.course_name,r.course_code,r.credit,r.grade_levels.join(";"),r.prerequisites,
      r.period_rule,r.schedule_model,r.campus_label,r.inclusion_eligible?"Yes":"No",r.max_sped,r.custom_sections,r.section_label
    ].map(q).join(","))];
    const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/csv"}));
    a.download="elevated-course-catalog-"+year+".csv"; a.click(); URL.revokeObjectURL(a.href);
  }

  if(!ready || loading && !authorized) return <main style={shell}><p>Checking course catalog access…</p></main>;
  if(!authorized) return <main style={shell}><h1>Course catalog access required</h1><p>{error || "Sign in with an authorized district or campus administrator account."}</p></main>;

  return <main style={shell}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:18,flexWrap:"wrap",marginBottom:20}}>
      <div><small style={{color:"#c4a8df",fontWeight:800,letterSpacing:2}}>MASTER SCHEDULING · COURSE CATALOG</small><h1 style={{fontSize:38,margin:"8px 0"}}>Course Offering</h1><p style={{color:"#c9c1d0",margin:0}}>Maintain the actual campus catalog students will request from. These records are stored in Supabase.</p></div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        <label>Campus<select style={control} value={schoolId} onChange={e=>setSchoolId(e.target.value)}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>School year<select style={control} value={year} onChange={e=>setYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
      </div>
    </header>
    {error&&<p role="alert" style={{padding:12,borderRadius:8,background:"#4b252d",color:"#ffe0e0"}}>{error}</p>}
    {message&&<p role="status" style={{padding:12,borderRadius:8,background:"#2e493c",color:"#d8ffe7"}}>{message}</p>}
    <section style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:14}}>
      <input style={{...control,maxWidth:460}} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search course, code, department…"/>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button style={button} onClick={add}>＋ Add Course</button>
        <button style={{...button,background:"transparent"}} onClick={exportCsv}>Export CSV</button>
        <CsvDataTools filename={"elevated-course-catalog-"+year} headers={headers} onImport={importRows}/>
        <button style={{...button,background:"#3f7b60"}} onClick={saveCatalog} disabled={saving}>{saving?"Saving…":"Save Catalog"}</button>
      </div>
    </section>
    <div style={{color:"#c9c1d0",fontSize:13,marginBottom:10}}>{shown.length} of {rows.length} course offerings · Changes are not saved until you select Save Catalog.</div>
    <div style={{overflow:"auto",border:"1px solid #5a5263",borderRadius:10}}>
      <table style={{borderCollapse:"collapse",width:"100%",minWidth:1900}}>
        <thead><tr>{headers.map(h=><th key={h} style={{position:"sticky",top:0,background:"#494352",color:"#eee",padding:11,textAlign:"left",fontSize:12,minWidth:130}}>{h}</th>)}<th style={{background:"#494352"}} /></tr></thead>
        <tbody>{shown.map(r=><tr key={r.draftKey}>
          {fields.map((field,i)=><td key={field} style={{padding:6,borderTop:"1px solid #514a5b",verticalAlign:"middle"}}>
            {field==="grade_levels"?<input aria-label={labelByField[field]} style={control} value={r.grade_levels.join(", ")} onChange={e=>update(r.draftKey,field,e.target.value.split(/[;,]/).map(v=>v.trim()).filter(Boolean))} placeholder="9, 10, 11, 12"/>:
            field==="inclusion_eligible"?<select aria-label={labelByField[field]} style={control} value={r.inclusion_eligible?"Yes":"No"} onChange={e=>update(r.draftKey,field,e.target.value==="Yes")}><option>No</option><option>Yes</option></select>:
            field==="period_rule"?<select aria-label={labelByField[field]} style={control} value={r.period_rule} onChange={e=>update(r.draftKey,field,e.target.value)}>{["Any Period","Athletics P1/P8","P1 + P2/P3","P6/P7 + P8","Specific Period","Semester Pair","Other"].map(v=><option key={v}>{v}</option>)}</select>:
            field==="schedule_model"?<select aria-label={labelByField[field]} style={control} value={r.schedule_model} onChange={e=>update(r.draftKey,field,e.target.value)}>{["Single Period","A/B Block","Daily","Semester (SEM)","Paired Semester Courses","Double Block","Other"].map(v=><option key={v}>{v}</option>)}</select>:
            field==="campus_label"?<input aria-label={labelByField[field]} style={control} value={r.campus_label} onChange={e=>update(r.draftKey,field,e.target.value)} placeholder="Campus / location"/>:
            <input aria-label={labelByField[field]} style={control} value={String((r as any)[field]??"")} onChange={e=>update(r.draftKey,field,e.target.value)} placeholder={labelByField[field]}/>}
          </td>)}
          <td style={{padding:6,borderTop:"1px solid #514a5b"}}><button style={{...button,background:"transparent",borderColor:"#796d85"}} onClick={()=>removeCourse(r)}>Remove</button></td>
        </tr>)}
        {!shown.length&&<tr><td colSpan={15} style={{padding:24,textAlign:"center",color:"#c9c1d0"}}>{loading?"Loading catalog…":"No course offerings for this campus and year. Import the Skyward catalog or add courses to begin."}</td></tr>}
        </tbody>
      </table>
    </div>
    <p style={{color:"#c9c1d0",fontSize:12,marginTop:14}}>Prerequisites are displayed to students as guidance. ElevatEd does not automatically determine eligibility from transcript data yet; counselor verification remains required.</p>
  </main>;
}
