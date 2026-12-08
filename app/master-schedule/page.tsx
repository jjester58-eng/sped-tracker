"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";
import { useRouter } from "next/navigation";
import styles from "./schedule.module.css";
import CsvDataTools from "../components/CsvDataTools";
import { validateMasterSchedulePlacement } from "@/lib/scheduling/validation";
import { buildScheduleScenario, type ScheduleScenario, type ScenarioDemandRow, type ScenarioPeriod, type ScenarioTeacher, type ScenarioExistingEntry } from "@/lib/scheduling/scenario";

type Teacher = { id: string; name: string | null; email: string | null };
type School = { id: string; district_id: string; name: string; school_code: string | null };
type Period = { id: string; name: string; sort_order: number | null; start_time: string | null; end_time: string | null };
type Entry = {
  id: string; teacher_id: string; class_period_id: string; entry_type: "teaching" | "conference" | "plc" | "off";
  course_name: string | null; subject: string | null; department: string | null; room: string | null;
  capacity: number | null; school_year: string; is_active: boolean;
};
type Inclusion = { id: string; schedule_entry_id: string; inclusion_teacher_id: string; school_year: string };

const yearOptions = ["2026-27", "2027-28", "2028-29"];
const families = ["Math", "English Language Arts", "Science", "Social Studies", "CTE", "Fine Arts", "Physical Education", "World Languages", "Other"];
const typeLabels: Record<Entry["entry_type"], string> = { teaching: "Teaching", conference: "Conference", plc: "PLC", off: "Off period" };

function subjectFamily(subject: string | null, department: string | null) {
  const value = `${subject || ""} ${department || ""}`.toLowerCase();
  if (/math|algebra|geometry|calculus|statistics|financial/.test(value)) return "math";
  if (/english|ela|reading|writing|language arts/.test(value)) return "english";
  if (/science|biology|chemistry|physics|environment/.test(value)) return "science";
  if (/history|social studies|geography|government|economics/.test(value)) return "social";
  if (/career|technical|cyber|computer|engineering|business|agriculture|health science/.test(value)) return "cte";
  if (/art|music|theatre|band|choir|dance/.test(value)) return "arts";
  if (/pe|physical education|athletics/.test(value)) return "pe";
  if (/spanish|french|language/.test(value)) return "language";
  return "other";
}


type DemandRow = {
  id: string; courseOfferingId?: string; source?: "student_requests" | "manual"; section: string; item: string; aDay: string; bDay: string;
  startTime: string; endTime: string; studentRequests: string; targetSize: string;
  maxSections: string; campusNotes: string;
};

const DEMAND_STORAGE_KEY = "spedtracker-master-schedule-demand";

function makeDemandRow(): DemandRow {
  return { id: `demand-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, section: "", item: "", aDay: "", bDay: "", startTime: "", endTime: "", studentRequests: "", targetSize: "25", maxSections: "6", campusNotes: "" };
}

function minutesBetween(start: string, end: string) {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const difference = (eh * 60 + em) - (sh * 60 + sm);
  return difference > 0 ? difference : 0;
}

function BuildScheduleWorkspace({ year, schoolId, districtId, periods, teachers, existingEntries }: {
  year: string;
  schoolId: string;
  districtId: string;
  periods: ScenarioPeriod[];
  teachers: ScenarioTeacher[];
  existingEntries: ScenarioExistingEntry[];
}) {
  const [rows, setRows] = useState<DemandRow[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [scenario, setScenario] = useState<ScheduleScenario | null>(null);
  const [aiReview, setAiReview] = useState("");
  const [aiReviewError, setAiReviewError] = useState("");
  const [aiReviewLoading, setAiReviewLoading] = useState(false);
  const [loadingDemand, setLoadingDemand] = useState(false);
  const [demandMessage, setDemandMessage] = useState("");
  const [demandError, setDemandError] = useState("");
  const supabase = useSupabase();
  const storageKey = `${DEMAND_STORAGE_KEY}-${schoolId}-${year}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      setRows(saved ? JSON.parse(saved) as DemandRow[] : []);
    } catch {
      setRows([]);
    }
    setScenario(null);
    setAiReview("");
    setAiReviewError("");
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey === storageKey) window.localStorage.setItem(storageKey, JSON.stringify(rows));
  }, [rows, loadedKey, storageKey]);

  const demandCsvHeaders = ["Section","Item / Course / Role","A Day Slot","B Day Slot","Start Time","End Time","Student Requests","Target Class Size","Max Sections (6-of-8 Load)","Campus / Travel / Lunch Notes"];
  function importDemandCsv(records:Record<string,string>[],mode:"append"|"replace"){
    const imported=records.map(record=>({id:`demand-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,section:record["Section"]||"",item:record["Item / Course / Role"]||"",aDay:record["A Day Slot"]||"",bDay:record["B Day Slot"]||"",startTime:record["Start Time"]||"",endTime:record["End Time"]||"",studentRequests:record["Student Requests"]||"",targetSize:record["Target Class Size"]||"25",maxSections:record["Max Sections (6-of-8 Load)"]||"6",campusNotes:record["Campus / Travel / Lunch Notes"]||""})).filter(row=>row.item.trim()||row.section.trim());
    setScenario(null);
    setAiReview("");
    setRows(current=>mode==="append"?[...current,...imported]:imported);
  }

  function updateRow(id: string, field: keyof DemandRow, value: string) {
    setScenario(null);
    setAiReview("");
    setRows(current => current.map(row => row.id === id ? { ...row, [field]: value } : row));
  }


  async function loadStudentRequestDemand() {
    if (!schoolId || !year || loadingDemand) return;
    setLoadingDemand(true); setDemandMessage(""); setDemandError("");
    try {
      const { data: windowRow, error: windowError } = await supabase.from("course_selection_windows")
        .select("id").eq("school_id", schoolId).eq("school_year", year).maybeSingle();
      if (windowError) throw windowError;
      if (!windowRow) throw new Error("No course selection window exists for this campus and school year yet.");
      const { data: requestRows, error: requestError } = await supabase.from("student_course_requests")
        .select("id,status").eq("window_id", windowRow.id).in("status", ["submitted","under_review","approved","scheduled"]);
      if (requestError) throw requestError;
      const requestIds = (requestRows || []).map((row: any) => row.id);
      if (!requestIds.length) throw new Error("There are no submitted or approved student course requests to load yet.");
      const { data: requestItems, error: itemError } = await supabase.from("student_course_request_items")
        .select("request_id,course_offering_id,choice_type").in("request_id", requestIds);
      if (itemError) throw itemError;
      const primaryItems = (requestItems || []).filter((item: any) => item.choice_type !== "alternate");
      const alternateItems = (requestItems || []).filter((item: any) => item.choice_type === "alternate");
      const courseIds = Array.from(new Set((requestItems || []).map((item: any) => item.course_offering_id)));
      if (!courseIds.length) throw new Error("Submitted requests do not contain any course selections.");
      const { data: catalog, error: catalogError } = await supabase.from("course_offerings")
        .select("id,course_name,course_code,department,subject,period_rule,schedule_model,prerequisites")
        .in("id", courseIds).eq("school_id", schoolId).eq("school_year", year);
      if (catalogError) throw catalogError;
      const imported: DemandRow[] = (catalog || []).map((course: any) => {
        const requests = new Set(primaryItems.filter((item: any) => item.course_offering_id === course.id).map((item: any) => item.request_id)).size;
        const alternates = new Set(alternateItems.filter((item: any) => item.course_offering_id === course.id).map((item: any) => item.request_id)).size;
        return {
          id: "request-demand-" + course.id, courseOfferingId: course.id, source: "student_requests",
          section: course.department || course.subject || "", item: course.course_name + (course.course_code ? " (" + course.course_code + ")" : ""),
          aDay: "", bDay: "", startTime: "", endTime: "", studentRequests: String(requests),
          targetSize: "25", maxSections: "6",
          campusNotes: [course.period_rule, course.schedule_model, course.prerequisites ? "Prerequisite: " + course.prerequisites : "", alternates ? "Alternate requests: " + alternates : ""].filter(Boolean).join(" · "),
        };
      }).filter((row: DemandRow) => Number(row.studentRequests) > 0);
      if (!imported.length) throw new Error("The submitted request set did not contain primary course choices.");
      setScenario(null); setAiReview(""); setAiReviewError("");
      setRows(current => {
        const importedIds = new Set(imported.map(row => row.courseOfferingId));
        const retained = current.filter(row => !row.courseOfferingId || !importedIds.has(row.courseOfferingId));
        return [...retained, ...imported];
      });
      setDemandMessage("Loaded aggregate requests for " + imported.length + " courses. Student names and individual records were not copied into the planning grid.");
    } catch (loadError: any) {
      setDemandError(loadError?.message || "Unable to load student request demand.");
    } finally { setLoadingDemand(false); }
  }

  const generateScenario = () => {
    setAiReview("");
    setAiReviewError("");
    setScenario(buildScheduleScenario({ demandRows: rows as ScenarioDemandRow[], periods, teachers, existingEntries }));
  };

  const reviewScenarioWithAI = async () => {
    if (!scenario || aiReviewLoading) return;
    setAiReviewLoading(true);
    setAiReview("");
    setAiReviewError("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (sessionError || !token) throw new Error("Your session expired. Sign in again.");
      const response = await fetch("/api/ai/schedule", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          districtId,
          schoolId,
          schoolYear: year,
          question: "Review this draft schedule scenario. Identify unsupported assumptions, period balance concerns, staffing gaps, and the human checks required before any schedule is built. Do not claim the scenario is feasible or recommend publishing it.",
          demandRows: rows.slice(0, 100),
          scenarioPlacements: scenario.placements.slice(0, 100),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The Schedule Assistant could not review this draft.");
      setAiReview(result.answer || "");
    } catch (reviewError) {
      setAiReviewError(reviewError instanceof Error ? reviewError.message : "The Schedule Assistant could not review this draft.");
    } finally {
      setAiReviewLoading(false);
    }
  };

  const totals = rows.reduce((result, row) => {
    const requests = Math.max(0, Number(row.studentRequests) || 0);
    const target = Math.max(0, Number(row.targetSize) || 0);
    const max = Math.max(0, Number(row.maxSections) || 0);
    const sections = target > 0 ? Math.ceil(requests / target) : 0;
    result.requests += requests;
    result.sections += sections;
    result.fte += max > 0 ? sections / max : 0;
    return result;
  }, { requests: 0, sections: 0, fte: 0 });

  return <section className={styles.panel}>
    <div className={styles.panelHeading}>
      <div><h2>Course Demand &amp; Staffing</h2><p>Build a proposed schedule from course requests, target class sizes, section limits, and campus constraints.</p></div>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><button className={styles.addDemandButton} type="button" onClick={loadStudentRequestDemand} disabled={loadingDemand}>{loadingDemand ? "Loading requests…" : "Load student requests"}</button><button className={styles.addDemandButton} type="button" onClick={() => { setScenario(null); setAiReview(""); setRows(current => [...current, makeDemandRow()]); }}>＋ Add course / role</button><button className={styles.addDemandButton} type="button" onClick={generateScenario} disabled={!rows.length || !periods.length}>Generate draft scenario</button><CsvDataTools filename={"build-schedule-demand-"+year} headers={demandCsvHeaders} onImport={importDemandCsv}/></div>
    </div>
    <div className={styles.demandNotice}>This is a planning workspace. Your entries are saved in this browser for the selected campus and school year and do not change the live Master Schedule. Student-request imports contain aggregate counts only.</div>{demandError && <div className={styles.error} role="alert">{demandError}</div>}{demandMessage && <div className={styles.success} role="status">{demandMessage}</div>}
    <div className={styles.demandMetrics}>
      <div><strong>{rows.length}</strong><span>Courses / roles</span></div>
      <div><strong>{totals.requests.toLocaleString()}</strong><span>Student requests</span></div>
      <div><strong>{totals.sections}</strong><span>Sections needed</span></div>
      <div><strong>{totals.fte.toFixed(2)}</strong><span>Staff FTE needed</span></div>
    </div>
    <div className={styles.demandTableWrap}>
      <table className={styles.demandTable}>
        <thead><tr>
          <th>Section</th><th>Item / Course / Role</th><th>A Day Slot</th><th>B Day Slot</th><th>Start Time</th><th>End Time</th><th>Length (Min)</th><th>Student Requests</th><th>Target Class Size</th><th>Sections Needed</th><th>Max Sections (6-of-8 Load)</th><th>Staff FTE Needed</th><th>Campus / Travel / Lunch Notes</th><th></th>
        </tr></thead>
        <tbody>
          {rows.map(row => {
            const requests = Math.max(0, Number(row.studentRequests) || 0);
            const target = Math.max(0, Number(row.targetSize) || 0);
            const max = Math.max(0, Number(row.maxSections) || 0);
            const sections = target > 0 ? Math.ceil(requests / target) : 0;
            const fte = max > 0 ? sections / max : 0;
            return <tr key={row.id}>
              <td><input aria-label="Section" value={row.section} onChange={e => updateRow(row.id, "section", e.target.value)} placeholder="Math" /></td>
              <td><input aria-label="Item, course, or role" value={row.item} onChange={e => updateRow(row.id, "item", e.target.value)} placeholder="Algebra I" /></td>
              <td><input aria-label="A Day Slot" value={row.aDay} onChange={e => updateRow(row.id, "aDay", e.target.value)} placeholder="P1" /></td>
              <td><input aria-label="B Day Slot" value={row.bDay} onChange={e => updateRow(row.id, "bDay", e.target.value)} placeholder="P1" /></td>
              <td><input aria-label="Start Time" type="time" value={row.startTime} onChange={e => updateRow(row.id, "startTime", e.target.value)} /></td>
              <td><input aria-label="End Time" type="time" value={row.endTime} onChange={e => updateRow(row.id, "endTime", e.target.value)} /></td>
              <td className={styles.calculatedCell}>{minutesBetween(row.startTime, row.endTime) || "—"}</td>
              <td><input aria-label="Student Requests" type="number" min="0" value={row.studentRequests} onChange={e => updateRow(row.id, "studentRequests", e.target.value)} placeholder="0" /></td>
              <td><input aria-label="Target Class Size" type="number" min="1" value={row.targetSize} onChange={e => updateRow(row.id, "targetSize", e.target.value)} /></td>
              <td className={styles.calculatedCell}>{sections}</td>
              <td><input aria-label="Max Sections (6-of-8 Load)" type="number" min="1" value={row.maxSections} onChange={e => updateRow(row.id, "maxSections", e.target.value)} /></td>
              <td className={styles.calculatedCell}>{fte.toFixed(2)}</td>
              <td><input aria-label="Campus, travel, or lunch notes" value={row.campusNotes} onChange={e => updateRow(row.id, "campusNotes", e.target.value)} placeholder="Campus / constraints" /></td>
              <td><button className={styles.remove} type="button" aria-label={`Remove ${row.item || "course"}`} onClick={() => { setScenario(null); setAiReview(""); setRows(current => current.filter(item => item.id !== row.id)); }}>Remove</button></td>
            </tr>;
          })}
          {!rows.length && <tr><td colSpan={14} className={styles.empty}>No planning rows yet. Select “Add course / role” to start building the schedule.</td></tr>}
        </tbody>
      </table>
    </div>
    <p className={styles.demandFootnote}>Sections Needed = Student Requests ÷ Target Class Size, rounded up. Staff FTE Needed = Sections Needed ÷ Max Sections. A zero or blank target prevents section calculations.</p>
    {scenario && <section className={styles.scenarioPanel} aria-live="polite">
      <div className={styles.panelHeading}>
        <div><h2>Draft schedule scenario</h2><p>Suggested period placements based on aggregate demand and unassigned teacher-period capacity.</p></div>
        <div className={styles.scenarioActions}><button className={styles.addDemandButton} type="button" onClick={reviewScenarioWithAI} disabled={aiReviewLoading}>{aiReviewLoading ? "Reviewing…" : "Review draft with AI"}</button><button className={styles.remove} type="button" onClick={() => { setScenario(null); setAiReview(""); setAiReviewError(""); }}>Clear scenario</button></div>
      </div>
      <div className={styles.demandMetrics}>
        <div><strong>{scenario.totalSections}</strong><span>Sections proposed</span></div>
        <div><strong>{scenario.placedSections}</strong><span>Staff capacity found</span></div>
        <div><strong>{scenario.staffingGaps}</strong><span>Staffing gaps</span></div>
        <div><strong>{scenario.invalidRows}</strong><span>Rows needing correction</span></div>
      </div>
      <div className={styles.scenarioTableWrap}>
        <table className={styles.scenarioTable}>
          <thead><tr><th>Course</th><th>Section</th><th>Suggested period</th><th>Staff free before placement</th><th>Review status</th></tr></thead>
          <tbody>{scenario.placements.map(item => <tr key={item.id}>
            <td><strong>{item.course}</strong><small>{item.department || "Department not specified"}</small></td>
            <td>{item.sectionNumber ? item.sectionNumber + " of " + item.sectionsRequired : "—"}</td>
            <td>{item.periodName || "No period available"}</td>
            <td>{item.availableStaffBeforePlacement}</td>
            <td><span className={item.status === "capacity_available" ? styles.scenarioReady : styles.scenarioWarning}>{item.status === "capacity_available" ? "Capacity found" : item.status === "invalid_demand" ? "Needs correction" : item.status === "no_periods" ? "No periods" : "Staffing gap"}</span><small>{item.note}</small></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className={styles.demandNotice}><strong>Not ready to publish.</strong> The planner does not assign named teachers, verify course qualifications, reserve rooms, or check student-level requests and prerequisites. It creates a reviewable starting point only.</div>
      <ul className={styles.scenarioAssumptions}>{scenario.assumptions.map(item => <li key={item}>{item}</li>)}</ul>
      {aiReviewError && <div className={styles.error} role="alert">{aiReviewError}</div>}
      {aiReview && <div className={styles.scenarioAiReview}><h3>Schedule Assistant review</h3><p>{aiReview}</p></div>}
    </section>}
  </section>;
}

export default function MasterSchedulePage() {
  const supabase = useSupabase();
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [inclusions, setInclusions] = useState<Inclusion[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [accessMessage, setAccessMessage] = useState("");
  const [year, setYear] = useState("2026-27");
  const [view, setView] = useState<"schedule" | "availability" | "build">("schedule");
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState("all");
  const [sort, setSort] = useState<{ key: string; direction: "asc" | "desc" }>({ key: "period", direction: "asc" });
  const [course, setCourse] = useState("");
  const [subject, setSubject] = useState("Math");
  const [department, setDepartment] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [room, setRoom] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [capacity, setCapacity] = useState("28");
  const [entryType, setEntryType] = useState<Entry["entry_type"]>("teaching");

  const db = supabase as any;
  const selectedSchool = schools.find(s => s.id === schoolId);
  const isABCampus = /^(WHS|NGC)$/i.test((selectedSchool?.school_code || "").trim()) || /\b(WHS|NGC)\b/i.test(selectedSchool?.name || "");
  const hasABPeriods = periods.filter(p => /^(A Day|B Day|Daily)\s*[-:·]/i.test(p.name)).length >= 8;
  const visiblePeriods = isABCampus && hasABPeriods ? periods.filter(p => /^(A Day|B Day|Daily)\s*[-:·]/i.test(p.name)) : periods;
  const displayPeriodName = (id: string) => {
    const name = periods.find(p => p.id === id)?.name || "Unknown period";
    return isABCampus && !/^(A Day|B Day|Daily)\s*[-:·]/i.test(name) ? "Daily - " + name : name;
  };

  useEffect(() => {
    let active = true;
    async function checkAccess() {
      setAuthChecked(false);
      setAuthorized(false);
      setAccessMessage("");
      try {
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) { router.replace("/admin/login"); return; }
        const [{ data: platformAdmin, error: platformError }, { data: memberships, error: membershipError }] = await Promise.all([
          db.rpc("is_platform_admin"),
          db.from("user_memberships").select("district_id,school_id,role,is_active").eq("user_id", user.id).eq("is_active", true),
        ]);
        if (platformError || membershipError) throw new Error("Your district scheduling access could not be verified.");
        const adminMemberships = (memberships || []).filter((membership: any) => ["district_admin", "school_admin"].includes(membership.role));
        const districtIds = Array.from(new Set(adminMemberships.map((membership: any) => membership.district_id)));
        if (!platformAdmin && districtIds.length === 0) throw new Error("Master Schedule access requires an active district administrator or campus administrator membership.");
        let entitlementQuery = db.from("district_module_entitlements").select("district_id").eq("module_key", "scheduling").eq("is_enabled", true);
        if (!platformAdmin) entitlementQuery = entitlementQuery.in("district_id", districtIds);
        const { data: entitlements, error: entitlementError } = await entitlementQuery;
        if (entitlementError) throw new Error("Scheduling module access could not be verified.");
        const enabledDistricts = new Set((entitlements || []).map((item: any) => item.district_id));
        let schoolQuery = db.from("schools").select("id,district_id,name,school_code").eq("is_active", true).order("name");
        if (!platformAdmin) schoolQuery = schoolQuery.in("district_id", districtIds);
        const { data: schoolRows, error: schoolError } = await schoolQuery;
        if (schoolError) throw new Error("Your authorized campuses could not be loaded.");
        const allowedSchools = (schoolRows || []).filter((school: School) => enabledDistricts.has(school.district_id) && (platformAdmin || adminMemberships.some((membership: any) => membership.district_id === school.district_id && (membership.school_id === null || membership.school_id === school.id))));
        if (!allowedSchools.length) throw new Error("No campus with an enabled Scheduling module is assigned to your account.");
        const { data: profile } = await db.from("user_profiles").select("active_school_id").eq("user_id", user.id).maybeSingle();
        const initialSchoolId = allowedSchools.some((school: School) => school.id === profile?.active_school_id) ? profile.active_school_id : allowedSchools[0].id;
        if (active) { setSchools(allowedSchools); setSchoolId(initialSchoolId); setAuthorized(true); }
      } catch (accessError: any) {
        if (active) setAccessMessage(accessError?.message || "You are not authorized to access this schedule.");
      } finally { if (active) setAuthChecked(true); }
    }
    checkAccess();
    return () => { active = false; };
  }, [supabase, router]);

  const load = useCallback(async () => {
    if (!authorized || !schoolId) return;
    setLoading(true); setError("");
    const [teacherResult, periodResult, entryResult, inclusionResult] = await Promise.all([
      db.from("teachers").select("id,name,email").eq("school_id", schoolId).eq("is_active", true).order("name"),
      db.from("class_periods").select("id,name,sort_order,start_time,end_time").eq("school_id", schoolId).eq("is_active", true).order("sort_order"),
      db.from("master_schedule_entries").select("id,teacher_id,class_period_id,entry_type,course_name,subject,department,room,capacity,school_year,is_active").eq("school_id", schoolId).eq("school_year", year).eq("is_active", true),
      db.from("inclusion_assignments").select("id,schedule_entry_id,inclusion_teacher_id,school_year").eq("school_id", schoolId).eq("school_year", year),
    ]);
    const firstError = teacherResult.error || periodResult.error || entryResult.error || inclusionResult.error;
    if (firstError) setError(firstError.message || "Unable to load schedule data. Apply the master schedule database setup script first if these tables are not yet available.");
    setTeachers(teacherResult.data || []);
    setPeriods(periodResult.data || []);
    setEntries(entryResult.data || []);
    setInclusions(inclusionResult.data || []);
    setLoading(false);
  }, [authorized, schoolId, year]);

  useEffect(() => { load(); }, [load]);

  const teacherName = (id: string) => teachers.find(t => t.id === id)?.name || "Unassigned";
  const periodName = (id: string) => periods.find(p => p.id === id)?.name || "Unknown period";
  const departments = useMemo(() => Array.from(new Set(entries.map(e => e.department).filter(Boolean) as string[])).sort(), [entries]);
  const subjects = useMemo(() => Array.from(new Set(entries.map(e => e.subject).filter(Boolean) as string[])).sort(), [entries]);

  const filteredEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = entries.filter(e => {
      const haystack = [e.course_name, e.subject, e.department, e.room, teacherName(e.teacher_id), periodName(e.class_period_id)].join(" ").toLowerCase();
      return (!term || haystack.includes(term)) &&
        (departmentFilter === "all" || e.department === departmentFilter) &&
        (subjectFilter === "all" || e.subject === subjectFilter) &&
        (periodFilter === "all" || e.class_period_id === periodFilter);
    });
    const field = (e: Entry): string | number => {
      if (sort.key === "period") return periods.find(p => p.id === e.class_period_id)?.sort_order ?? 999;
      if (sort.key === "teacher") return teacherName(e.teacher_id).toLowerCase();
      if (sort.key === "course") return (e.course_name || typeLabels[e.entry_type]).toLowerCase();
      if (sort.key === "room") return (e.room || "").toLowerCase();
      if (sort.key === "department") return (e.department || "").toLowerCase();
      if (sort.key === "subject") return (e.subject || "").toLowerCase();
      return e.entry_type;
    };
    return rows.sort((a,b) => {
      const av = field(a), bv = field(b);
      const cmp = typeof av === "number" && typeof bv === "number" ? av-bv : String(av).localeCompare(String(bv));
      return sort.direction === "asc" ? cmp : -cmp;
    });
  }, [entries, search, departmentFilter, subjectFilter, periodFilter, sort, teachers, periods]);

  const availability = useMemo(() => teachers.flatMap(teacher => visiblePeriods.map(period => {
    const own = entries.find(e => e.teacher_id === teacher.id && e.class_period_id === period.id);
    const inclusion = inclusions.find(a => a.inclusion_teacher_id === teacher.id && entries.some(e => e.id === a.schedule_entry_id && e.class_period_id === period.id));
    const inclusionEntry = inclusion ? entries.find(e => e.id === inclusion.schedule_entry_id) : undefined;
    if (own) return { teacher, period, status: own.entry_type === "teaching" ? "Teaching" : own.entry_type === "conference" ? "Conference" : own.entry_type === "plc" ? "PLC" : "Off period", detail: own.course_name || typeLabels[own.entry_type], room: own.room || "—", isOff: own.entry_type !== "teaching" };
    if (inclusionEntry) return { teacher, period, status: "Teaching · Inclusion", detail: inclusionEntry.course_name || "Class support", room: inclusionEntry.room || "—", isOff: false };
    return { teacher, period, status: "Unrecorded", detail: "No schedule entry recorded", room: "—", isOff: false };
  })), [teachers, visiblePeriods, entries, inclusions]);

  const filteredAvailability = availability.filter(row =>
    (periodFilter === "all" || row.period.id === periodFilter) &&
    (availabilityFilter === "all" || (availabilityFilter === "off" ? row.isOff : availabilityFilter === "teaching" ? row.status.startsWith("Teaching") : row.status === "Unrecorded")) &&
    (!search.trim() || `${row.teacher.name} ${row.status} ${row.detail} ${row.room}`.toLowerCase().includes(search.trim().toLowerCase()))
  );

  async function addEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!teacherId || !periodId) { setError("Choose a teacher and period."); return; }
    if (entryType === "teaching" && (!course.trim() || !room.trim())) { setError("Teaching entries need a course and classroom."); return; }
    const placementIssues = validateMasterSchedulePlacement({
      teacher_id: teacherId,
      class_period_id: periodId,
      period_name: displayPeriodName(periodId),
      room: entryType === "teaching" ? room : null,
      entry_type: entryType,
    }, entries.map(entry => ({ ...entry, period_name: displayPeriodName(entry.class_period_id) })));
    if (placementIssues.length) { setError(placementIssues.map(issue => issue.message).join(" ")); return; }
    if (inclusions.some(a => a.inclusion_teacher_id === teacherId && entries.some(e => e.id === a.schedule_entry_id && e.class_period_id === periodId))) { setError("That teacher is already assigned as inclusion support during this period."); return; }
    setSaving(true); setError(""); setSuccess("");
    const { data, error: insertError } = await db.from("master_schedule_entries").insert({
      school_id: schoolId, teacher_id: teacherId, class_period_id: periodId, entry_type: entryType,
      course_name: entryType === "teaching" ? course.trim() : null,
      subject: entryType === "teaching" ? subject : null,
      department: entryType === "teaching" ? department.trim() || null : null,
      room: entryType === "teaching" ? room.trim() : null,
      capacity: entryType === "teaching" ? Number(capacity) || 28 : null,
      school_year: year, is_active: true,
    }).select("id,teacher_id,class_period_id,entry_type,course_name,subject,department,room,capacity,school_year,is_active").single();
    if (insertError) setError(insertError.message);
    else { setEntries(old => [...old, data]); setCourse(""); setDepartment(""); setRoom(""); setSuccess("Schedule entry saved."); }
    setSaving(false);
  }

  async function removeEntry(entry: Entry) {
    if (!window.confirm("Remove this schedule entry? Any inclusion assignment linked to it will also be removed.")) return;
    const { error: deleteError } = await db.from("master_schedule_entries").delete().eq("id", entry.id).eq("school_id", schoolId);
    if (deleteError) setError(deleteError.message);
    else { setEntries(old => old.filter(e => e.id !== entry.id)); setInclusions(old => old.filter(a => a.schedule_entry_id !== entry.id)); setSuccess("Schedule entry removed."); }
  }

  function sortBy(key: string) { setSort(old => ({ key, direction: old.key === key && old.direction === "asc" ? "desc" : "asc" })); }

  if (!authChecked) return <main className={styles.page}><div className={styles.shell}>Checking administrator access…</div></main>;
  if (!authorized) return <main className={styles.page}><div className={styles.shell}><h1>Scheduling access required</h1><p>{accessMessage || "Sign in with an authorized district or campus administrator account."}</p><a href="/admin/login">Go to login</a></div></main>;

  return <main className={styles.page}><div className={styles.shell}>
    <header className={styles.header}><div><span className={styles.kicker}>CAMPUS SCHEDULING</span><h1>Master Schedule</h1><p>One shared schedule for classroom teachers, availability, and inclusion coverage.</p></div><div style={{display:"flex",gap:12,alignItems:"end",flexWrap:"wrap"}}><label className={styles.yearPicker}>Campus<select value={schoolId} onChange={e=>{setSchoolId(e.target.value);setEntries([]);setTeachers([]);setPeriods([]);setInclusions([]);}}>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className={styles.yearPicker}>School year<select value={year} onChange={e=>setYear(e.target.value)}>{yearOptions.map(y=><option key={y}>{y}</option>)}</select></label><a href={`/ai-assistants?schoolId=${schoolId}&schoolYear=${year}`} style={{padding:"10px 13px",borderRadius:8,background:"#2459a6",color:"#fff",fontWeight:700,textDecoration:"none"}}>AI Schedule Assistant ↗</a></div></header>
    <div className={styles.tabs}><button className={view==="schedule"?styles.active:""} onClick={()=>setView("schedule")}>Master schedule</button><button className={view==="availability"?styles.active:""} onClick={()=>setView("availability")}>Teacher availability</button><button className={view==="build"?styles.active:""} onClick={()=>setView("build")}>Build Schedule</button></div>
    {view!=="build" && <div className={styles.metrics}><div><strong>{entries.filter(e=>e.entry_type==="teaching").length}</strong><span>Teaching assignments</span></div><div><strong>{teachers.length}</strong><span>Teachers</span></div><div><strong>{entries.filter(e=>e.entry_type!=="teaching").length}</strong><span>Non-teaching blocks</span></div><div><strong>{inclusions.length}</strong><span>Inclusion assignments</span></div></div>}
    {error && <div className={styles.error} role="alert">{error}</div>}{success && <div className={styles.success} role="status">{success}</div>}
    {view!=="build" && <div className={styles.filters}><input aria-label="Search schedule" placeholder="Search teacher, course, room, department…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Filter department" value={departmentFilter} onChange={e=>setDepartmentFilter(e.target.value)}><option value="all">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select><select aria-label="Filter subject" value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option value="all">All subjects</option>{subjects.map(s=><option key={s}>{s}</option>)}</select><select aria-label="Filter period" value={periodFilter} onChange={e=>setPeriodFilter(e.target.value)}><option value="all">All periods</option>{visiblePeriods.map(p=><option key={p.id} value={p.id}>{displayPeriodName(p.id)}</option>)}</select>{view==="availability" && <select aria-label="Filter availability" value={availabilityFilter} onChange={e=>setAvailabilityFilter(e.target.value)}><option value="all">All statuses</option><option value="off">Off / Conference / PLC</option><option value="teaching">Teaching</option><option value="unknown">Unrecorded</option></select>}</div>}
    {view==="build" ? <BuildScheduleWorkspace year={year} schoolId={schoolId} districtId={selectedSchool?.district_id || ""} periods={visiblePeriods} teachers={teachers} existingEntries={entries.map(entry => ({ ...entry, period_name: displayPeriodName(entry.class_period_id), entry_type: entry.entry_type }))}/> : view==="schedule" ? <>
      {isABCampus && <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>WHS / NGC A-B rotation</h2><p>Daily Periods 1 and 8; A-day Periods 2, 4, 6; B-day Periods 3, 5, 7.</p></div>
          {!hasABPeriods && <button type="button" className={styles.addDemandButton} onClick={async () => {
            const base = periods.filter(p => !/^(A Day|B Day|Daily)\s*[-:·]/i.test(p.name));
            const plan = [
              { pattern: "Daily", slots: [1, 8], offset: 1 },
              { pattern: "A Day", slots: [2, 4, 6], offset: 2 },
              { pattern: "B Day", slots: [3, 5, 7], offset: 3 },
            ];
            const additions = plan.flatMap(group => group.slots.flatMap(slot => {
              const source = base.find(p => Number((p.name.match(/\d+/) || [])[0]) === slot) || base.find(p => Number(p.sort_order) === slot);
              if (!source) return [];
              const name = group.pattern + " - " + source.name;
              if (periods.some(p => p.name.toLowerCase() === name.toLowerCase())) return [];
              return [{ school_id: schoolId, name, sort_order: (Number(source.sort_order) || slot) * 100 + group.offset, start_time: source.start_time, end_time: source.end_time, is_active: true }];
            }));
            if (!additions.length) { setError("Could not create A/B periods. Confirm the campus has eight base periods ordered 1 through 8."); return; }
            setSaving(true); setError("");
            const { data, error: setupError } = await db.from("class_periods").insert(additions).select("id,name,sort_order,start_time,end_time");
            if (setupError) setError(setupError.message);
            else { setPeriods(old => [...old, ...(data || [])]); setSuccess("A/B periods created. New assignments can now be placed on their correct rotation day."); }
            setSaving(false);
          }} disabled={saving}>Set up A/B periods</button>}
        </div>
        {hasABPeriods && <p className={styles.demandNotice}>A/B periods are configured. Daily periods overlap both rotations; A-day and B-day periods remain separate.</p>}
        {!hasABPeriods && <p className={styles.demandNotice}>This creates distinct period records in this campus only. Existing unlabelled periods are treated as daily; no existing schedule entries are changed.</p>}
      </section>}
      <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Add schedule entry</h2><p>Teaching, conference, PLC, and off-period records all live in the same schedule.</p></div></div>
        <form className={styles.entryForm} onSubmit={addEntry}>
          <label>Entry type<select value={entryType} onChange={e=>setEntryType(e.target.value as Entry["entry_type"])}><option value="teaching">Teaching</option><option value="conference">Conference</option><option value="plc">PLC</option><option value="off">Off period</option></select></label>
          <label>Teacher<select value={teacherId} onChange={e=>setTeacherId(e.target.value)} required><option value="">Choose teacher</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.name || "Unnamed teacher"}</option>)}</select></label>
          <label>Meeting period<select value={periodId} onChange={e=>setPeriodId(e.target.value)} required><option value="">Choose period</option>{visiblePeriods.map(p=><option key={p.id} value={p.id}>{displayPeriodName(p.id)}</option>)}</select></label>
          {entryType==="teaching" && <><label>Course<input value={course} onChange={e=>setCourse(e.target.value)} placeholder="Course name" required/></label><label>Subject family<select value={subject} onChange={e=>setSubject(e.target.value)}>{families.map(f=><option key={f}>{f}</option>)}</select></label><label>Department<input value={department} onChange={e=>setDepartment(e.target.value)} placeholder="Department"/></label><label>Classroom<input value={room} onChange={e=>setRoom(e.target.value)} placeholder="Room number" required/></label><label>Capacity<input type="number" min="1" max="60" value={capacity} onChange={e=>setCapacity(e.target.value)}/></label></>}
          <button disabled={saving} type="submit">{saving?"Saving…":"＋ Add to schedule"}</button>
        </form>
      </section>
      <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Schedule entries</h2><p>{filteredEntries.length} matching records · Select a column heading to sort.</p></div></div>
        {loading ? <p className={styles.empty}>Loading schedule…</p> : <div className={styles.tableWrap}><table><thead><tr>{[["period","Period"],["course","Course / block"],["teacher","Teacher"],["subject","Subject"],["department","Department"],["room","Classroom"],["type","Type"]].map(([key,label])=><th key={key}><button className={styles.sortButton} onClick={()=>sortBy(key)}>{label}{sort.key===key?(sort.direction==="asc"?" ↑":" ↓"):" ↕"}</button></th>)}<th>Capacity</th><th></th></tr></thead><tbody>{filteredEntries.map(e=><tr key={e.id}><td>{displayPeriodName(e.class_period_id)}</td><td><strong>{e.course_name || typeLabels[e.entry_type]}</strong></td><td>{teacherName(e.teacher_id)}</td><td><span className={`${styles.subjectTag} ${styles[subjectFamily(e.subject,e.department)]}`}>{e.subject || "—"}</span></td><td>{e.department || "—"}</td><td>{e.room || "—"}</td><td>{typeLabels[e.entry_type]}</td><td>{e.capacity ?? "—"}</td><td><button className={styles.remove} onClick={()=>removeEntry(e)}>Remove</button></td></tr>)}{!filteredEntries.length && <tr><td colSpan={9} className={styles.empty}>No schedule entries match those filters.</td></tr>}</tbody></table></div>}
      </section>
      <div className={styles.legend}><b>Subject colors:</b><span className={styles.math}>Math</span><span className={styles.english}>English / ELA</span><span className={styles.science}>Science</span><span className={styles.social}>Social Studies</span><span className={styles.cte}>CTE</span><span className={styles.arts}>Fine Arts</span><span className={styles.pe}>PE</span></div>
    </> : <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Teacher availability</h2><p>Conference and PLC count as non-teaching time. A blank period is shown as Unrecorded—not assumed available.</p></div></div>
      <div className={styles.tableWrap}><table><thead><tr><th>Teacher</th><th>Period</th><th>Status</th><th>Class / activity</th><th>Room</th></tr></thead><tbody>{filteredAvailability.map((row,i)=><tr key={row.teacher.id+"-"+row.period.id}><td><strong>{row.teacher.name}</strong></td><td>{displayPeriodName(row.period.id)}</td><td><span className={row.isOff?styles.offTag:row.status==="Unrecorded"?styles.unknownTag:styles.teachingTag}>{row.status}</span></td><td>{row.detail}</td><td>{row.room}</td></tr>)}{!filteredAvailability.length&&<tr><td colSpan={5} className={styles.empty}>No availability records match those filters.</td></tr>}</tbody></table></div>
    </section>}
    <footer className={styles.footer}>ELEVATED · {schools.find(s=>s.id===schoolId)?.name || "CAMPUS"} · {year}</footer>
  </div></main>;
}
