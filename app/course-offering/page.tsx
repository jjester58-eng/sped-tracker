"use client";

import { useCallback,useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";
import CsvDataTools from "../components/CsvDataTools";

type School={id:string;name:string};
type Course={id:string;category:string;department:string;name:string;code:string;credits:string;grade:string;prerequisite:string;periodRule:string;model:string;campus:string;inclusion:string;maxSped:string;customSections:string;sectionLabel:string;is_active:boolean};
const LABELS=["Category","Department","Course Name","Course Code","Credits","Grade Level","Prerequisite","Period / Block Rule","Block Structure / Schedule Model","Campus / Location","Inclusion Eligible?","Max SPED / Incl","Custom Sections (Override)","Specific Section Label / Paired Sem Courses"];
const panel:React.CSSProperties={background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,padding:14};
const input:React.CSSProperties={width:"100%",minWidth:120,padding:8,border:"1px solid #cbd5e1",borderRadius:6,background:"#fff",color:"#1e293b",font: "inherit",boxSizing:"border-box"};
const blank=():Course=>({id:"new-"+Math.random().toString(36).slice(2),category:"Course Offering",department:"",name:"",code:"",credits:"1",grade:"9-12",prerequisite:"",periodRule:"Any Period",model:"Single Period",campus:"",inclusion:"No",maxSped:"8",customSections:"",sectionLabel:"",is_active:true});
function fromDb(r:any):Course{return{id:r.id,category:r.category||"Course Offering",department:r.department||"",name:r.course_name||"",code:r.course_code||"",credits:r.credit==null?"1":String(r.credit),grade:Array.isArray(r.grade_levels)?r.grade_levels.join(", "):"",prerequisite:r.prerequisites||"",periodRule:r.period_rule||"Any Period",model:r.schedule_model||"Single Period",campus:r.campus_label||"",inclusion:r.inclusion_eligible?"Yes":"No",maxSped:r.max_sped==null?"8":String(r.max_sped),customSections:r.custom_sections||"",sectionLabel:r.section_label||"",is_active:r.is_active!==false};}
function toDb(r:Course,school_id:string,school_year:string){return{school_id,school_year,category:r.category||null,department:r.department||null,course_name:r.name.trim(),course_code:r.code.trim()||null,credit:r.credits===""?null:Number(r.credits),grade_levels:r.grade.split(",").map(x=>x.trim()).filter(Boolean),prerequisites:r.prerequisite||null,period_rule:r.periodRule,schedule_model:r.model,campus_label:r.campus||null,inclusion_eligible:r.inclusion==="Yes",max_sped:r.maxSped===""?null:Number(r.maxSped),custom_sections:r.customSections||null,section_label:r.sectionLabel||null,is_active:r.is_active};}
export default function CourseOffering(){
 const db=useSupabase() as any,router=useRouter();
 const [ready,setReady]=useState(false),[schools,setSchools]=useState<School[]>([]),[schoolId,setSchoolId]=useState("");
 const [year,setYear]=useState("2027-2028"),[rows,setRows]=useState<Course[]>([]),[search,setSearch]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!schoolId)return;
  const {data,error}=await db.from("course_offerings").select("*").eq("school_id",schoolId).eq("school_year",year).order("department").order("course_name");
  if(error)throw error;setRows((data||[]).map(fromDb));
 },[db,schoolId,year]);
 useEffect(()=>{(async()=>{const {data:{session}}=await db.auth.getSession();if(!session){router.replace("/login");return;}const {data:admin,error}=await db.rpc("is_admin");if(error||admin!==true){router.replace("/");return;}const {data,error:schoolError}=await db.from("schools").select("id,name").eq("is_active",true).order("name");if(schoolError)throw schoolError;setSchools(data||[]);if(data?.length)setSchoolId(data[0].id);setReady(true);})().catch((e:any)=>setError(e.message));},[db,router]);
 useEffect(()=>{if(ready&&schoolId)load().catch((e:any)=>setError(e.message));},[ready,schoolId,year,load]);
 const shown=useMemo(()=>rows.filter(r=>(r.department+" "+r.name+" "+r.code+" "+r.category).toLowerCase().includes(search.toLowerCase())),[rows,search]);
 const update=(id:string,key:keyof Course,value:string|boolean)=>setRows(v=>v.map(r=>r.id===id?{...r,[key]:value}:r));
 async function saveAll(){
  if(!schoolId)return;setBusy(true);setError("");setNotice("");
  try{const updated:Course[]=[];for(const row of rows){if(!row.name.trim())continue;const payload=toDb(row,schoolId,year);if(row.id.startsWith("new-")){const {data,error}=await db.from("course_offerings").insert(payload).select("*").single();if(error)throw error;updated.push(fromDb(data));}else{const {data,error}=await db.from("course_offerings").update(payload).eq("id",row.id).select("*").single();if(error)throw error;updated.push(fromDb(data));}}setRows(updated);setNotice("Course catalog saved to ElevatEd for "+year+".");}
  catch(e:any){setError(e.message||"Unable to save course catalog.");}finally{setBusy(false);}
 }
 async function remove(row:Course){if(row.id.startsWith("new-")){setRows(v=>v.filter(x=>x.id!==row.id));return;}if(!confirm("Remove "+row.name+" from this school-year offering?"))return;const {error}=await db.from("course_offerings").delete().eq("id",row.id);if(error)setError(error.message);else setRows(v=>v.filter(x=>x.id!==row.id));}
 function importRows(records:Record<string,string>[],mode:"append"|"replace"){
  const imported=records.map(r=>({id:"new-"+Math.random().toString(36).slice(2),category:r["Category"]||"Course Offering",department:r["Department"]||"",name:r["Course Name"]||"",code:r["Course Code"]||"",credits:r["Credits"]||"1",grade:r["Grade Level"]||"9-12",prerequisite:r["Prerequisite"]||"",periodRule:r["Period / Block Rule"]||"Any Period",model:r["Block Structure / Schedule Model"]||"Single Period",campus:r["Campus / Location"]||"",inclusion:r["Inclusion Eligible?"]||"No",maxSped:r["Max SPED / Incl"]||"8",customSections:r["Custom Sections (Override)"]||"",sectionLabel:r["Specific Section Label / Paired Sem Courses"]||"",is_active:true})).filter(r=>r.name.trim());
  setRows(current=>mode==="append"?[...current,...imported]:imported);
 }
 function exportCsv(){const q=(s:string)=>'"'+s.replace(/"/g,'""')+'"';const data=[LABELS.map(q).join(","),...rows.map(r=>[r.category,r.department,r.name,r.code,r.credits,r.grade,r.prerequisite,r.periodRule,r.model,r.campus,r.inclusion,r.maxSped,r.customSections,r.sectionLabel].map(q).join(","))].join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data],{type:"text/csv"}));a.download="course-offering-"+year+".csv";a.click();URL.revokeObjectURL(a.href);}
 if(!ready)return <main style={{padding:30}}>Checking administrator access…</main>;
 return <main style={{minHeight:"100vh",background:"#f1f5f9",color:"#0f172a",padding:28}}>
  <div style={{maxWidth:1500,margin:"0 auto"}}>
   <header style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:16,flexWrap:"wrap",marginBottom:20}}>
    <div><small style={{color:"#6d28d9",fontWeight:850,letterSpacing:2}}>MASTER SCHEDULING · COURSE CATALOG</small><h1 style={{fontSize:32,margin:"7px 0"}}>Course Offering</h1><p style={{color:"#64748b"}}>Manage the actual courses available for each campus and school year. Student course selection reads from this catalog.</p></div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button onClick={()=>setRows(v=>[...v,blank()])} style={{...buttonStyle}}>＋ Add course</button><button onClick={exportCsv} style={secondary}>Export CSV</button><CsvDataTools filename="course-offering" headers={LABELS} onImport={importRows}/><button disabled={busy} onClick={saveAll} style={saveStyle}>{busy?"Saving…":"Save catalog"}</button></div>
   </header>
   {error&&<div role="alert" style={{...panel,borderColor:"#fecaca",color:"#991b1b",marginBottom:12}}>{error}</div>}{notice&&<div role="status" style={{...panel,borderColor:"#bbf7d0",color:"#166534",marginBottom:12}}>{notice}</div>}
   <section style={{...panel,display:"flex",gap:12,flexWrap:"wrap",alignItems:"end",marginBottom:14}}>
    <label style={{minWidth:230,flex:1}}>Campus<select style={{...input,marginTop:5}} value={schoolId} onChange={e=>setSchoolId(e.target.value)}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label style={{minWidth:170}}>School year<input style={{...input,marginTop:5}} value={year} onChange={e=>setYear(e.target.value)}/></label>
    <label style={{minWidth:240,flex:1}}>Search<input style={{...input,marginTop:5}} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Course, code, department…"/></label>
    <span style={{color:"#64748b",fontSize:13}}>{shown.length} shown · {rows.length} total</span>
   </section>
   <div style={{overflow:"auto",border:"1px solid #cbd5e1",borderRadius:12,background:"#fff"}}><table style={{borderCollapse:"collapse",width:"100%",minWidth:1900,fontSize:13}}><thead><tr>{LABELS.map(x=><th key={x} style={{position:"sticky",top:0,background:"#e2e8f0",padding:10,textAlign:"left",color:"#334155"}}>{x}</th>)}<th style={{background:"#e2e8f0"}}>Active</th><th style={{background:"#e2e8f0"}}></th></tr></thead><tbody>{shown.map(r=><tr key={r.id} style={{borderTop:"1px solid #e2e8f0"}}>{[
  ["category","text"],["department","text"],["name","text"],["code","text"],["credits","number"],["grade","text"],["prerequisite","text"],["periodRule","select"],["model","select"],["campus","text"],["inclusion","select"],["maxSped","number"],["customSections","text"],["sectionLabel","text"]
 ].map(([key,type],i)=><td key={key} style={{padding:5}}>{type==="select"&&key==="periodRule"?<select style={input} value={(r as any)[key]} onChange={e=>update(r.id,key as keyof Course,e.target.value)}>{["Any Period","Athletics P1/P8","P1 + P2/P3","P6/P7 + P8","Specific Period","Semester Pair","Other"].map(x=><option key={x}>{x}</option>)}</select>:type==="select"?<select style={input} value={(r as any)[key]} onChange={e=>update(r.id,key as keyof Course,e.target.value)}><option>No</option><option>Yes</option></select>:<input style={input} type={type} value={(r as any)[key]} onChange={e=>update(r.id,key as keyof Course,e.target.value)}/>}</td>)}<td style={{padding:5}}><input type="checkbox" checked={r.is_active} onChange={e=>update(r.id,"is_active",e.target.checked)}/></td><td style={{padding:5}}><button onClick={()=>remove(r)} style={secondary}>Remove</button></td></tr>)}</tbody></table>{!shown.length&&<p style={{padding:20,color:"#64748b"}}>No courses are loaded for this campus and year. Add courses or import the course catalog CSV, then save.</p>}</div>
   <p style={{color:"#64748b",fontSize:13,marginTop:14}}>Course records are stored in Supabase and scoped to the selected campus/year. No local demo catalog is substituted. Use grade levels as comma-separated values (for example: 9, 10, 11, 12).</p>
  </div>
 </main>;
}
const buttonStyle:React.CSSProperties={background:"#2563eb",color:"#fff",border:0,borderRadius:8,padding:"10px 14px",fontWeight:750,cursor:"pointer"};
const saveStyle:React.CSSProperties={...buttonStyle,background:"#047857"};
const secondary:React.CSSProperties={background:"#fff",color:"#334155",border:"1px solid #cbd5e1",borderRadius:8,padding:"9px 12px",fontWeight:700,cursor:"pointer"};
