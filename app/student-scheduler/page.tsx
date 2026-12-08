"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";
import { validateStudentSchedulePlacement } from "@/lib/scheduling/validation";
import { buildScheduleReview } from "@/lib/scheduling/review";

type School = { id: string; district_id: string; name: string; school_code: string | null };
type Student = { id: string; name: string; grade_level: string | null; local_student_id: string | null };
type Teacher = { id: string; name: string };
type Period = { id: string; name: string; sort_order: number | null };
type Section = { id: string; teacher_id: string; class_period_id: string; course_offering_id: string | null; course_name: string | null; subject: string | null; room: string | null; capacity: number | null };
type ApprovedRequest = { id: string; student_id: string };
type ApprovedRequestItem = { id: string; request_id: string; course_offering_id: string; choice_type: string; preference_rank: number };
type RequestCourse = { id: string; course_name: string; course_code: string | null };
type ScheduleEntry = { id: string; student_id: string; master_schedule_entry_id: string | null; course_offering_id: string | null; class_period_id: string | null; teacher_id: string | null; course_name: string; room: string | null };

const years = ["2026-27", "2027-28", "2028-29"];
const shell: CSSProperties = { maxWidth: 1240, margin: "0 auto", padding: "32px 22px 64px" };
const panel: CSSProperties = { background: "var(--card, #fff)", border: "1px solid var(--border, #e2e8f0)", borderRadius: 14, padding: 20, marginTop: 18 };
const field: CSSProperties = { display: "grid", gap: 6, fontSize: 13, fontWeight: 600 };
const control: CSSProperties = { width: "100%", minHeight: 42, border: "1px solid var(--border, #cbd5e1)", borderRadius: 8, padding: "8px 10px", background: "var(--background, #fff)", color: "var(--foreground, #172033)" };
const primary: CSSProperties = { border: 0, borderRadius: 8, padding: "11px 16px", background: "#2459a6", color: "#fff", fontWeight: 700, cursor: "pointer" };

export default function StudentSchedulerPage() {
  const supabase = useSupabase();
  const router = useRouter();
  const db = supabase as any;
  const [authorized, setAuthorized] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [accessMessage, setAccessMessage] = useState("");
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [schoolYear, setSchoolYear] = useState("2026-27");
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [scheduleRows, setScheduleRows] = useState<ScheduleEntry[]>([]);
  const [approvedRequests, setApprovedRequests] = useState<ApprovedRequest[]>([]);
  const [approvedRequestItems, setApprovedRequestItems] = useState<ApprovedRequestItem[]>([]);
  const [requestCourses, setRequestCourses] = useState<RequestCourse[]>([]);
  const [requestSectionSelections, setRequestSectionSelections] = useState<Record<string, string>>({});
  const [studentId, setStudentId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function checkAccess() {
      try {
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) { router.replace("/admin/login"); return; }
        const [{ data: platformAdmin, error: platformError }, { data: memberships, error: membershipError }] = await Promise.all([
          db.rpc("is_platform_admin"),
          db.from("user_memberships").select("district_id,school_id,role").eq("user_id", user.id).eq("is_active", true),
        ]);
        if (platformError || membershipError) throw new Error("Your scheduling permissions could not be verified.");
        const admins = (memberships || []).filter((m: any) => ["district_admin", "school_admin"].includes(m.role));
        const districtIds = Array.from(new Set(admins.map((m: any) => m.district_id)));
        if (!platformAdmin && !districtIds.length) throw new Error("Student scheduling requires district or campus administrator access.");
        let entitlementQuery = db.from("district_module_entitlements").select("district_id").eq("module_key", "scheduling").eq("is_enabled", true);
        if (!platformAdmin) entitlementQuery = entitlementQuery.in("district_id", districtIds);
        const { data: entitlements, error: entitlementError } = await entitlementQuery;
        if (entitlementError) throw new Error("Scheduling module access could not be verified.");
        const enabledDistricts = new Set((entitlements || []).map((item: any) => item.district_id));
        let schoolQuery = db.from("schools").select("id,district_id,name,school_code").eq("is_active", true).order("name");
        if (!platformAdmin) schoolQuery = schoolQuery.in("district_id", districtIds);
        const { data: schoolRows, error: schoolError } = await schoolQuery;
        if (schoolError) throw new Error("Authorized campuses could not be loaded.");
        const allowed = (schoolRows || []).filter((s: School) => enabledDistricts.has(s.district_id) && (platformAdmin || admins.some((m: any) => m.district_id === s.district_id && (m.school_id === null || m.school_id === s.id))));
        if (!allowed.length) throw new Error("No campus with an enabled Scheduling module is assigned to your account.");
        const { data: profile } = await db.from("user_profiles").select("active_school_id").eq("user_id", user.id).maybeSingle();
        const preferred = allowed.find((s: School) => s.id === profile?.active_school_id);
        if (active) { setSchools(allowed); setSchoolId(preferred?.id || allowed[0].id); setAuthorized(true); }
      } catch (e: any) {
        if (active) setAccessMessage(e?.message || "You are not authorized to access student scheduling.");
      } finally { if (active) setAuthChecked(true); }
    }
    checkAccess();
    return () => { active = false; };
  }, [supabase, router]);

  const load = useCallback(async () => {
    if (!authorized || !schoolId) return;
    setLoading(true); setError("");
    const [sr, tr, pr, mr, er, ar] = await Promise.all([
      db.from("students").select("id,name,grade_level,local_student_id").eq("school_id", schoolId).eq("is_active", true).order("name"),
      db.from("teachers").select("id,name").eq("school_id", schoolId).eq("is_active", true).order("name"),
      db.from("class_periods").select("id,name,sort_order").eq("school_id", schoolId).eq("is_active", true).order("sort_order"),
      db.from("master_schedule_entries").select("id,teacher_id,class_period_id,course_offering_id,course_name,subject,room,capacity").eq("school_id", schoolId).eq("school_year", schoolYear).eq("is_active", true).eq("entry_type", "teaching"),
      db.from("student_schedule_entries").select("id,student_id,master_schedule_entry_id,course_offering_id,class_period_id,teacher_id,course_name,room").eq("school_id", schoolId).eq("school_year", schoolYear).eq("is_active", true),
      db.from("student_course_requests").select("id,student_id").eq("school_id", schoolId).eq("status", "approved"),
    ]);
    const failure = sr.error || tr.error || pr.error || mr.error || er.error || ar.error;
    if (failure) setError(failure.message || "Unable to load schedule records.");
    setStudents(sr.data || []); setTeachers(tr.data || []); setPeriods(pr.data || []);
    setSections(mr.data || []); setScheduleRows(er.data || []);
    const approved = (ar.data || []) as ApprovedRequest[];
    setApprovedRequests(approved);
    if (approved.length) {
      const { data: itemRows, error: itemError } = await db.from("student_course_request_items").select("id,request_id,course_offering_id,choice_type,preference_rank").in("request_id", approved.map(row => row.id)).order("preference_rank");
      if (itemError) setError(itemError.message || "Unable to load approved course choices.");
      const items = (itemRows || []) as ApprovedRequestItem[];
      setApprovedRequestItems(items);
      const offeringIds = Array.from(new Set(items.map(item => item.course_offering_id)));
      if (offeringIds.length) {
        const { data: courseRows, error: courseError } = await db.from("course_offerings").select("id,course_name,course_code").in("id", offeringIds).eq("school_id", schoolId).eq("school_year", schoolYear);
        if (courseError) setError(courseError.message || "Unable to load course catalog details.");
        setRequestCourses((courseRows || []) as RequestCourse[]);
      } else setRequestCourses([]);
    } else { setApprovedRequestItems([]); setRequestCourses([]); }
    setRequestSectionSelections({});
    setLoading(false);
  }, [authorized, schoolId, schoolYear]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setScheduleRows([]); setStudents([]); setSections([]); setTeachers([]); setPeriods([]); setStudentId(""); setSectionId(""); }, [schoolId, schoolYear]);
  useEffect(() => { if (!students.some(s => s.id === studentId)) setStudentId(students[0]?.id || ""); }, [students, studentId]);

  const selectedStudent = students.find(s => s.id === studentId) || null;
  const selectedSection = sections.find(s => s.id === sectionId) || null;
  const teacherName = (id: string | null) => teachers.find(t => t.id === id)?.name || "Unassigned";
  const periodName = (id: string | null) => {
    const name = periods.find(p => p.id === id)?.name || "Period not set";
    const campusName = schools.find(s => s.id === schoolId)?.name || "";
    const isABCampus = /\b(WHS|NGC)\b/i.test(campusName) || /^(WHS|NGC)$/i.test(schools.find(s => s.id === schoolId)?.school_code || "");
    return isABCampus && !/^(A Day|B Day|Daily)\s*[-:·]/i.test(name) ? "Daily - " + name : name;
  };
  const enrollmentCount = (id: string) => scheduleRows.filter(r => r.master_schedule_entry_id === id).length;
  const pendingApprovedChoices = useMemo(() => approvedRequestItems.filter(item => item.choice_type !== "alternate").flatMap(item => {
    const request = approvedRequests.find(row => row.id === item.request_id);
    if (!request || scheduleRows.some(row => row.student_id === request.student_id && (row.course_offering_id === item.course_offering_id || sections.some(section => section.id === row.master_schedule_entry_id && section.course_offering_id === item.course_offering_id)))) return [];
    const course = requestCourses.find(row => row.id === item.course_offering_id);
    const student = students.find(row => row.id === request.student_id);
    return [{ item, student, course }];
  }), [approvedRequestItems, approvedRequests, requestCourses, scheduleRows, sections, students]);
  const studentSchedule = useMemo(() => scheduleRows.filter(r => r.student_id === studentId).sort((a, b) => (periods.find(p => p.id === a.class_period_id)?.sort_order ?? 999) - (periods.find(p => p.id === b.class_period_id)?.sort_order ?? 999)), [scheduleRows, studentId, periods]);
  const scheduleReview = useMemo(() => buildScheduleReview({
    students,
    sections: sections.map(section => ({ ...section, period_name: periodName(section.class_period_id) })),
    entries: scheduleRows.map(entry => ({ ...entry, period_name: periodName(entry.class_period_id) })),
    requests: approvedRequests,
    requestItems: approvedRequestItems,
    courses: requestCourses,
  }), [students, sections, scheduleRows, approvedRequests, approvedRequestItems, requestCourses, schoolId, schoolYear, periods]);
  const filteredStudents = students.filter(s => !search.trim() || s.name.toLowerCase().includes(search.trim().toLowerCase()) || (s.local_student_id || "").toLowerCase().includes(search.trim().toLowerCase()));

  async function addAssignment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStudent || !selectedSection) { setError("Choose a student and a section."); return; }
    const placementIssues = validateStudentSchedulePlacement(
      selectedStudent.id,
      { ...selectedSection, period_name: periodName(selectedSection.class_period_id) },
      scheduleRows.map(row => ({ ...row, period_name: periodName(row.class_period_id) })),
      enrollmentCount(selectedSection.id),
    );
    if (placementIssues.length) { setError(placementIssues.map(issue => issue.message).join(" ")); return; }
    setSaving(true); setError(""); setSuccess("");
    const payload = { school_id: schoolId, student_id: selectedStudent.id, master_schedule_entry_id: selectedSection.id, course_offering_id: selectedSection.course_offering_id, class_period_id: selectedSection.class_period_id, teacher_id: selectedSection.teacher_id, course_name: selectedSection.course_name || "Unnamed course", room: selectedSection.room, school_year: schoolYear, is_active: true };
    const { data, error: insertError } = await db.from("student_schedule_entries").insert(payload).select("id,student_id,master_schedule_entry_id,course_offering_id,class_period_id,teacher_id,course_name,room").single();
    if (insertError) setError(insertError.message);
    else { setScheduleRows(rows => [...rows, data]); setSectionId(""); setSuccess("Student schedule assignment saved."); }
    setSaving(false);
  }

  async function assignApprovedRequest(item: ApprovedRequestItem) {
    const request = approvedRequests.find(row => row.id === item.request_id);
    const student = request ? students.find(row => row.id === request.student_id) : null;
    const section = sections.find(row => row.id === requestSectionSelections[item.id]);
    if (!request || !student || !section || section.course_offering_id !== item.course_offering_id) { setError("Choose a matching master schedule section for this approved request."); return; }
    const placementIssues = validateStudentSchedulePlacement(student.id, { ...section, period_name: periodName(section.class_period_id) }, scheduleRows.map(row => ({ ...row, period_name: periodName(row.class_period_id) })), enrollmentCount(section.id));
    if (placementIssues.length) { setError(placementIssues.map(issue => issue.message).join(" ")); return; }
    setSaving(true); setError(""); setSuccess("");
    const payload = { school_id: schoolId, student_id: student.id, master_schedule_entry_id: section.id, course_offering_id: section.course_offering_id, class_period_id: section.class_period_id, teacher_id: section.teacher_id, course_name: section.course_name || "Unnamed course", room: section.room, school_year: schoolYear, is_active: true };
    const { data, error: insertError } = await db.from("student_schedule_entries").insert(payload).select("id,student_id,master_schedule_entry_id,course_offering_id,class_period_id,teacher_id,course_name,room").single();
    if (insertError) setError(insertError.message || "Unable to assign this approved course request.");
    else { setScheduleRows(rows => [...rows, data]); setRequestSectionSelections(current => { const next = { ...current }; delete next[item.id]; return next; }); setSuccess(student.name + " was assigned to " + (section.course_name || "the selected section") + "."); }
    setSaving(false);
  }

  async function removeAssignment(entry: ScheduleEntry) {
    if (!window.confirm("Remove this student from the selected section?")) return;
    const { error: deleteError } = await db.from("student_schedule_entries").delete().eq("id", entry.id).eq("school_id", schoolId);
    if (deleteError) setError(deleteError.message);
    else { setScheduleRows(rows => rows.filter(r => r.id !== entry.id)); setSuccess("Schedule assignment removed."); }
  }

  if (!authChecked) return <main style={shell}><p>Checking scheduling access…</p></main>;
  if (!authorized) return <main style={shell}><h1>Scheduling access required</h1><p>{accessMessage || "Sign in with an authorized administrator account."}</p><a href="/admin/login">Go to login</a></main>;

  return <main style={shell}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 18, flexWrap: "wrap" }}>
      <div><p style={{ color: "#64748b", fontWeight: 700, letterSpacing: 1.5, fontSize: 11 }}>ELEVATED · SCHEDULING</p><h1 style={{ fontSize: 32, margin: "4px 0" }}>Student Scheduler</h1><p style={{ color: "#64748b", margin: 0 }}>Assign students to master schedule sections and catch conflicts before Skyward export.</p></div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <label style={field}>Campus<select style={control} value={schoolId} onChange={e => setSchoolId(e.target.value)}>{schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label style={field}>School year<select style={control} value={schoolYear} onChange={e => setSchoolYear(e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select></label>
      </div>
    </header>
    {error && <p role="alert" style={{ ...panel, borderColor: "#dc2626", color: "#b91c1c" }}>{error}</p>}
    {success && <p role="status" style={{ ...panel, borderColor: "#16a34a", color: "#166534" }}>{success}</p>}
    <section style={panel}>
      <h2 style={{ marginTop: 0 }}>Assign a student to a section</h2>
      <form onSubmit={addAssignment} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 14, alignItems: "end" }}>
        <label style={field}>Student<select style={control} value={studentId} onChange={e => setStudentId(e.target.value)} required><option value="">Choose student</option>{students.map(s => <option key={s.id} value={s.id}>{s.name} · Grade {s.grade_level || "—"}</option>)}</select></label>
        <label style={field}>Master schedule section<select style={control} value={sectionId} onChange={e => setSectionId(e.target.value)} required><option value="">Choose section</option>{sections.map(s => <option key={s.id} value={s.id}>{s.course_name || "Course"} · {periodName(s.class_period_id)} · {teacherName(s.teacher_id)}</option>)}</select></label>
        <button type="submit" disabled={saving || !students.length || !sections.length} style={{ ...primary, opacity: saving || !students.length || !sections.length ? .55 : 1 }}>{saving ? "Saving…" : "Add to student schedule"}</button>
      </form>
      <p style={{ color: "#64748b", fontSize: 12, marginBottom: 0 }}>Only active students and teaching sections for this campus and year are available. Database permissions remain authoritative.</p>
    </section>
    <section style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><div><h2 style={{ margin: "0 0 5px" }}>Approved course request queue</h2><p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Match approved student choices to catalog-linked sections. Alternate choices are not automatically assigned.</p></div><strong style={{ fontSize: 24 }}>{pendingApprovedChoices.length} pending</strong></div>
      {pendingApprovedChoices.length ? <div style={{ display: "grid", gap: 10, marginTop: 14 }}>{pendingApprovedChoices.map(({ item, student, course }) => {
        const matches = sections.filter(section => section.course_offering_id === item.course_offering_id);
        const openMatches = matches.filter(section => section.capacity == null || enrollmentCount(section.id) < section.capacity);
        return <article key={item.id} style={{ border: "1px solid var(--border, #e2e8f0)", borderRadius: 10, padding: 13, display: "grid", gridTemplateColumns: "minmax(180px,1fr) minmax(220px,1fr) auto", gap: 12, alignItems: "center" }}>
          <div><strong>{student?.name || "Student record unavailable"}</strong><div style={{ color: "#64748b", fontSize: 12 }}>Grade {student?.grade_level || "—"} · {item.choice_type} choice #{item.preference_rank}</div></div>
          <div><strong>{course?.course_name || "Course unavailable"}</strong><div style={{ color: "#64748b", fontSize: 12 }}>{course?.course_code || "No course code"} · {matches.length} matching section(s)</div></div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {openMatches.length ? <><select aria-label={"Section for " + (student?.name || "student") + " - " + (course?.course_name || "course")} style={{ ...control, minWidth: 230 }} value={requestSectionSelections[item.id] || ""} onChange={e => setRequestSectionSelections(current => ({ ...current, [item.id]: e.target.value }))}><option value="">Choose open section</option>{openMatches.map(section => <option key={section.id} value={section.id}>{periodName(section.class_period_id)} · {teacherName(section.teacher_id)} · {section.room || "No room"} · {enrollmentCount(section.id)}/{section.capacity ?? "—"}</option>)}</select><button type="button" style={primary} disabled={saving || !requestSectionSelections[item.id]} onClick={() => assignApprovedRequest(item)}>Assign</button></> : <span style={{ color: "#9a5b18", fontSize: 12 }}>{matches.length ? "All matching sections are full" : "No linked section yet"}</span>}
          </div>
        </article>;
      })}</div> : <p style={{ color: "#64748b", marginBottom: 0 }}>No unassigned approved course choices. Approve student requests first, then link course sections in the Master Schedule Grid.</p>}
    </section>
    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div><h2 style={{margin:"0 0 5px"}}>Schedule conflict & completion review</h2><p style={{margin:0,color:"#64748b",fontSize:13}}>A staff review queue for approved course requests. Nothing is approved, published, or exported automatically.</p></div>
        <strong style={{fontSize:13,color:"#64748b"}}>{scheduleReview.ready.length} ready for review</strong>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,marginTop:14}}>
        {[
          ["Students with conflicts",String(new Set(scheduleReview.conflicts.map(item=>item.student.id)).size)],
          ["Unassigned requested courses",String(scheduleReview.missing.length)],
          ["Capacity warnings",String(scheduleReview.capacity.length)],
          ["Ready for human review",String(scheduleReview.ready.length)],
        ].map(([label,value])=><div key={label} style={{border:"1px solid var(--border, #e2e8f0)",borderRadius:10,padding:13}}><div style={{fontSize:25,fontWeight:800}}>{value}</div><div style={{fontSize:12,color:"#64748b"}}>{label}</div></div>)}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:14,marginTop:16}}>
        <div><h3 style={{fontSize:15,margin:"0 0 8px"}}>Period conflicts</h3>
          {scheduleReview.conflicts.length? scheduleReview.conflicts.map((item,index)=><div key={item.first.id+"-"+item.second.id} style={{padding:"9px 0",borderBottom:"1px solid var(--border, #e2e8f0)",fontSize:12}}><strong>{item.student.name}</strong><div style={{color:"#64748b"}}>{item.first.course_name} · {item.first.period_name} overlaps {item.second.course_name} · {item.second.period_name}</div></div>):<p style={{fontSize:12,color:"#64748b"}}>No overlapping student assignments found.</p>}
        </div>
        <div><h3 style={{fontSize:15,margin:"0 0 8px"}}>Missing requested courses</h3>
          {scheduleReview.missing.length?scheduleReview.missing.map((item,index)=><div key={item.student.id+"-"+(item.course?.id||index)} style={{padding:"9px 0",borderBottom:"1px solid var(--border, #e2e8f0)",fontSize:12}}><strong>{item.student.name}</strong><div>{item.course?.course_name||"Course unavailable"}</div><div style={{color:"#9a5b18"}}>{item.reason}</div></div>):<p style={{fontSize:12,color:"#64748b"}}>All required/elective items from approved requests are assigned.</p>}
        </div>
        <div><h3 style={{fontSize:15,margin:"0 0 8px"}}>Sections near capacity</h3>
          {scheduleReview.capacity.length?scheduleReview.capacity.map(item=><div key={item.section.id} style={{padding:"9px 0",borderBottom:"1px solid var(--border, #e2e8f0)",fontSize:12}}><strong>{item.section.period_name} · {item.section.course_offering_id?requestCourses.find(course=>course.id===item.section.course_offering_id)?.course_name||"Teaching section":"Teaching section"}</strong><div style={{color:item.over?"#b91c1c":"#9a5b18"}}>{item.enrolled}/{item.section.capacity} seats · {item.percent}%{item.over?" · Over capacity":""}</div></div>):<p style={{fontSize:12,color:"#64748b"}}>No sections at or above 90% capacity.</p>}
        </div>
        <div><h3 style={{fontSize:15,margin:"0 0 8px"}}>Ready for human approval</h3>
          {scheduleReview.ready.length?scheduleReview.ready.map(student=><div key={student.id} style={{padding:"9px 0",borderBottom:"1px solid var(--border, #e2e8f0)",fontSize:12}}><strong>{student.name}</strong><div style={{color:"#64748b"}}>Approved requested courses are assigned and no period conflicts were detected. Review the full schedule before final approval.</div></div>):<p style={{fontSize:12,color:"#64748b"}}>No students currently meet the review-ready criteria.</p>}
        </div>
      </div>
      <p style={{fontSize:11,color:"#64748b",marginBottom:0}}>Readiness checks only the approved required/elective course requests currently loaded and schedule conflicts/capacity. It does not verify prerequisites, graduation requirements, lunch, program rules, teacher qualifications, or final district policy.</p>
    </section>
    <section style={{ ...panel, display: "grid", gridTemplateColumns: "minmax(220px,.75fr) minmax(0,2fr)", gap: 20 }}>
      <div><h2 style={{ marginTop: 0 }}>Student roster</h2><input style={control} placeholder="Search student…" value={search} onChange={e => setSearch(e.target.value)} /><div style={{ display: "grid", gap: 6, marginTop: 10, maxHeight: 520, overflowY: "auto" }}>
        {filteredStudents.map(s => <button key={s.id} onClick={() => setStudentId(s.id)} style={{ textAlign: "left", border: s.id === studentId ? "2px solid #2563eb" : "1px solid var(--border, #e2e8f0)", background: s.id === studentId ? "rgba(37,99,235,.08)" : "transparent", color: "var(--foreground, #172033)", padding: 11, borderRadius: 9, cursor: "pointer" }}><strong>{s.name}</strong><span style={{ display: "block", color: "#64748b", fontSize: 12 }}>Grade {s.grade_level || "—"}</span></button>)}
        {!filteredStudents.length && <p style={{ color: "#64748b" }}>No active students found for this campus.</p>}
      </div></div>
      <div><h2 style={{ marginTop: 0 }}>{selectedStudent ? selectedStudent.name + "’s schedule" : "Select a student"}</h2><p style={{ color: "#64748b", marginTop: -8 }}>{selectedStudent ? "Grade " + (selectedStudent.grade_level || "—") + " · " + studentSchedule.length + " assigned classes" : "Choose a student from the roster."}</p>
        {loading ? <p>Loading schedules…</p> : studentSchedule.length ? <div style={{ display: "grid", gap: 8 }}>{studentSchedule.map(r => <article key={r.id} style={{ border: "1px solid var(--border, #e2e8f0)", borderRadius: 10, padding: 13, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><div><strong>{periodName(r.class_period_id)} · {r.course_name}</strong><div style={{ color: "#64748b", fontSize: 13 }}>{teacherName(r.teacher_id)} · Room {r.room || "—"}</div></div><button onClick={() => removeAssignment(r)} style={{ border: "1px solid #dc2626", color: "#b91c1c", background: "transparent", borderRadius: 7, padding: "7px 10px", cursor: "pointer" }}>Remove</button></article>)}</div> : <div style={{ padding: 22, border: "1px dashed var(--border, #cbd5e1)", borderRadius: 10, color: "#64748b" }}>{selectedStudent ? "No class assignments yet for this student and school year." : "Select a student to begin."}</div>}
      </div>
    </section>
    <section style={panel}><h2 style={{ marginTop: 0 }}>Section enrollment</h2><div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}><thead><tr>{["Course","Period","Teacher","Room","Enrollment","Capacity"].map(label => <th key={label} style={{ textAlign: "left", padding: 10, borderBottom: "1px solid var(--border, #e2e8f0)" }}>{label}</th>)}</tr></thead><tbody>{sections.map(s => <tr key={s.id}>{[s.course_name || "Course",periodName(s.class_period_id),teacherName(s.teacher_id),s.room || "—",String(enrollmentCount(s.id)),s.capacity == null ? "—" : String(s.capacity)].map((v,i) => <td key={i} style={{ padding: 10, borderBottom: "1px solid var(--border, #e2e8f0)" }}>{v}</td>)}</tr>)}{!sections.length && <tr><td colSpan={6} style={{ padding: 14, color: "#64748b" }}>No master schedule teaching sections exist for this campus and year.</td></tr>}</tbody></table></div></section>
    <footer style={{ color: "#64748b", fontSize: 12, marginTop: 24 }}>ElevatEd · Administrator-only scheduling workspace · This page does not write to Skyward.</footer>
  </main>;
}
