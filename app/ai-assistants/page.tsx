"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type Membership = { district_id: string; school_id: string | null; role: string; enabled_modules: string[] };
type School = { id: string; district_id: string; name: string; school_code: string | null };
type AssistantSetting = { district_id: string; assistant_key: string; is_enabled: boolean; data_use_approved: boolean; model_allowlist: string[] };
type AccessibleStudent = { id: string; name: string; school_id: string };
type DemandRow = { section?: string; item?: string; aDay?: string; bDay?: string; startTime?: string; endTime?: string; studentRequests?: string; targetSize?: string; maxSections?: string };

const YEARS = ["2026-27", "2027-28", "2028-29"];
const TASKS = [
  { id: "demand", title: "Review course demand", description: "Evaluate aggregate request counts, sections needed, and staffing estimates." },
  { id: "coverage", title: "Find coverage gaps", description: "Identify unrecorded periods and schedule coverage questions." },
  { id: "inclusion", title: "Review inclusion coverage", description: "Look for possible support-period conflicts and missing assignments." },
  { id: "overview", title: "Summarize the schedule", description: "Produce an administrator-ready overview of the recorded schedule." },
];

export default function AIAssistantsPage() {
  const supabase = useSupabase();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [settings, setSettings] = useState<AssistantSetting[]>([]);
  const [accessibleStudents, setAccessibleStudents] = useState<AccessibleStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [spedTask, setSpedTask] = useState("summary");
  const [spedLoading, setSpedLoading] = useState(false);
  const [spedAnswer, setSpedAnswer] = useState("");
  const [spedError, setSpedError] = useState("");
  const [moduleEnabled, setModuleEnabled] = useState<string[]>([]);
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [schoolYear, setSchoolYear] = useState("2026-27");
  const [task, setTask] = useState("demand");
  const [customQuestion, setCustomQuestion] = useState("");
  const [questionLoading, setQuestionLoading] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setSetupError("");
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      router.replace("/admin/login");
      return;
    }
    const { data: platformFlag } = await supabase.rpc("is_platform_admin");
    setPlatformAdmin(platformFlag === true);
    const { data: memberRows, error: membershipError } = await (supabase as any)
      .from("user_memberships")
      .select("district_id,school_id,role,enabled_modules")
      .eq("user_id", userData.user.id)
      .eq("is_active", true);
    if (membershipError) {
      setSetupError("Your district and campus access could not be loaded.");
      setLoading(false);
      return;
    }
    const rows = (memberRows || []) as Membership[];
    setMemberships(rows);
    const districtIds = Array.from(new Set(rows.map(row => row.district_id).filter(Boolean)));
    let schoolQuery = (supabase as any).from("schools").select("id,district_id,name,school_code").eq("is_active", true);
    if (!platformFlag) {
      if (!districtIds.length) {
        setSchools([]);
        setSettings([]);
        setModuleEnabled([]);
        setLoading(false);
        return;
      }
      schoolQuery = schoolQuery.in("district_id", districtIds);
    }
    const { data: schoolRows, error: schoolError } = await schoolQuery.order("name");
    if (schoolError) setSetupError("Campus options could not be loaded for your account.");
    const allowedSchoolIds = new Set(rows.map(row => row.school_id).filter(Boolean));
    const districtWide = rows.some(row => row.school_id === null && ["district_admin"].includes(row.role));
    const visibleSchools = (schoolRows || []).filter((school: School) =>
      platformFlag || districtWide || allowedSchoolIds.has(school.id)
    ) as School[];
    setSchools(visibleSchools);
    const params = new URLSearchParams(window.location.search);
    const requestedSchoolId = params.get("schoolId");
    const requestedYear = params.get("schoolYear");
    if (requestedYear && YEARS.includes(requestedYear)) setSchoolYear(requestedYear);
    setSchoolId(current => requestedSchoolId && visibleSchools.some(s => s.id === requestedSchoolId)
      ? requestedSchoolId
      : current && visibleSchools.some(s => s.id === current) ? current : visibleSchools[0]?.id || "");

    const effectiveDistrictIds = districtIds.length ? districtIds : Array.from(new Set(visibleSchools.map(s => s.district_id)));
    if (effectiveDistrictIds.length) {
      const [{ data: aiRows, error: aiError }, { data: entitlements, error: entitlementError }] = await Promise.all([
        (supabase as any).from("district_ai_assistant_settings")
          .select("district_id,assistant_key,is_enabled,data_use_approved,model_allowlist")
          .in("district_id", effectiveDistrictIds),
        (supabase as any).from("district_module_entitlements")
          .select("district_id,is_enabled")
          .in("district_id", effectiveDistrictIds)
          .eq("module_key", "ai_assistants"),
      ]);
      if (aiError) setSetupError("District AI controls are not installed in this environment yet. Assistants remain disabled.");
      else setSettings(aiRows || []);
      if (entitlementError) setModuleEnabled([]);
      else setModuleEnabled((entitlements || []).filter((row: any) => row.is_enabled).map((row: any) => row.district_id));
    } else {
      setSettings([]);
      setModuleEnabled([]);
    }
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => { void load(); }, [load]);

  const selectedSchool = schools.find(s => s.id === schoolId);
  const selectedMemberships = memberships.filter(m => m.district_id === selectedSchool?.district_id);
  const canUseSchedule = platformAdmin || selectedMemberships.some(m =>
    ["district_admin", "school_admin", "scheduler"].includes(m.role)
    && (m.school_id === null || m.school_id === schoolId)
  );
  const scheduleSetting = settings.find(s => s.district_id === selectedSchool?.district_id && s.assistant_key === "schedule");
  const spedSetting = settings.find(s => s.district_id === selectedSchool?.district_id && s.assistant_key === "sped_progress");
  const canUseSped = platformAdmin || selectedMemberships.some(m => ["district_admin", "school_admin", "case_manager"].includes(m.role) && (m.school_id === null || m.school_id === schoolId));
  const selectedStudent = accessibleStudents.find(s => s.id === selectedStudentId);
  const spedReady = Boolean(selectedSchool && selectedStudent && canUseSped && moduleEnabled.includes(selectedSchool.district_id) && spedSetting?.is_enabled && spedSetting?.data_use_approved && Array.isArray(spedSetting.model_allowlist) && spedSetting.model_allowlist.length);
  const scheduleReady = Boolean(
    selectedSchool && canUseSchedule && moduleEnabled.includes(selectedSchool.district_id)
    && scheduleSetting?.is_enabled && scheduleSetting?.data_use_approved
    && Array.isArray(scheduleSetting.model_allowlist) && scheduleSetting.model_allowlist.length
  );

  useEffect(() => {
    if (!selectedSchool || !canUseSped) {
      setAccessibleStudents([]);
      setSelectedStudentId("");
      return;
    }
    let active = true;
    const loadStudents = async () => {
      const { data, error: studentError } = await (supabase as any)
        .from("students")
        .select("id,name,school_id")
        .eq("school_id", selectedSchool.id)
        .eq("is_active", true)
        .order("name")
        .limit(500);
      if (!active) return;
      if (studentError) {
        setAccessibleStudents([]);
        setSelectedStudentId("");
        setSpedError("Assigned student records could not be loaded for this account.");
        return;
      }
      const rows = (data || []) as AccessibleStudent[];
      setAccessibleStudents(rows);
      setSelectedStudentId(current => current && rows.some(s => s.id === current) ? current : rows[0]?.id || "");
      setSpedError("");
    };
    void loadStudents();
    return () => { active = false; };
  }, [selectedSchool?.id, canUseSped, supabase]);

  async function askAssistant() {
    if (!selectedSchool || !scheduleReady || questionLoading) return;
    setQuestionLoading(true);
    setAnswer("");
    setError("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (sessionError || !token) throw new Error("Your session expired. Sign in again.");

      let demandRows: DemandRow[] = [];
      try {
        const raw = window.localStorage.getItem(`spedtracker-master-schedule-demand-${schoolId}-${schoolYear}`);
        if (raw) demandRows = JSON.parse(raw);
      } catch {
        demandRows = [];
      }

      const response = await fetch("/api/ai/schedule", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          districtId: selectedSchool.district_id,
          schoolId,
          schoolYear,
          questionKey: task,
          question: customQuestion.trim(),
          demandRows: demandRows.slice(0, 100),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The Schedule Assistant could not respond.");
      setAnswer(result.answer || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The Schedule Assistant could not respond.");
    } finally {
      setQuestionLoading(false);
    }
  }

  async function askSpedAssistant() {
    if (!selectedSchool || !selectedStudent || !spedReady || spedLoading) return;
    setSpedLoading(true);
    setSpedAnswer("");
    setSpedError("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (sessionError || !token) throw new Error("Your session expired. Sign in again.");
      const response = await fetch("/api/ai/sped-progress", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ districtId: selectedSchool.district_id, schoolId: selectedSchool.id, studentId: selectedStudent.id, task: spedTask }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The SPED Progress Assistant could not respond.");
      setSpedAnswer(result.answer || "");
    } catch (err) {
      setSpedError(err instanceof Error ? err.message : "The SPED Progress Assistant could not respond.");
    } finally {
      setSpedLoading(false);
    }
  }

  if (loading) return <main style={styles.page}><div style={styles.shell}>Loading AI access settings…</div></main>;

  return <main style={styles.page}>
    <div style={styles.shell}>
      <header style={styles.header}>
        <div>
          <div style={styles.kicker}>ELEVATED INTELLIGENCE</div>
          <h1 style={styles.title}>AI Assistants</h1>
          <p style={styles.subtitle}>Practical support for scheduling and special education teams. Every assistant is advisory; staff remain responsible for decisions and official records.</p>
        </div>
        <button type="button" onClick={() => void load()} style={styles.secondary}>Refresh access</button>
      </header>

      {setupError && <div role="status" style={styles.warning}>{setupError}</div>}

      <section style={styles.panel}>
        <div style={styles.kicker}>ASSISTANT 01 · SCHEDULING</div>
        <h2 style={styles.panelTitle}>Schedule Assistant</h2>
        <p style={styles.body}>Review course demand, staffing estimates, period coverage, and inclusion assignments. The assistant does not receive student names or individual student records, and it cannot edit or publish the master schedule.</p>
        <div style={styles.grid}>
          <label style={styles.label}>Campus
            <select value={schoolId} onChange={e => { setSchoolId(e.target.value); setAnswer(""); setError(""); }} style={styles.input}>
              {schools.map(s => <option key={s.id} value={s.id}>{s.name}{s.school_code ? ` · ${s.school_code}` : ""}</option>)}
            </select>
          </label>
          <label style={styles.label}>School year
            <select value={schoolYear} onChange={e => setSchoolYear(e.target.value)} style={styles.input}>
              {YEARS.map(y => <option key={y}>{y}</option>)}
            </select>
          </label>
          <label style={styles.label}>Review task
            <select value={task} onChange={e => setTask(e.target.value)} style={styles.input}>
              {TASKS.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
        </div>
        <p style={styles.taskDescription}>{TASKS.find(t => t.id === task)?.description}</p>
        <label style={styles.label}>Ask a scheduling question
          <textarea value={customQuestion} onChange={e => setCustomQuestion(e.target.value)} maxLength={500} placeholder="Example: What staffing gaps should we resolve before building student schedules?" style={{ ...styles.input, minHeight: 92, resize: "vertical" }} />
        </label>
        <p style={{ ...styles.taskDescription, marginTop: 6 }}>Use aggregate scheduling information only. Do not include student names, IDs, contact details, or IEP information.</p>
        {!schools.length && <div style={styles.warning}>No campus is currently available to this account. Ask a district administrator to verify your membership.</div>}
        {selectedSchool && !scheduleReady && <div style={styles.notice}>
          <strong>Not enabled yet.</strong> The Schedule Assistant requires the district AI module, documented district approval for this assistant, an approved model, and the global AI switch. It remains disabled until all checks pass.
        </div>}
        <button type="button" disabled={!scheduleReady || questionLoading} onClick={() => void askAssistant()} style={{ ...styles.primary, opacity: !scheduleReady || questionLoading ? 0.55 : 1, cursor: !scheduleReady || questionLoading ? "not-allowed" : "pointer" }}>
          {questionLoading ? "Reviewing schedule…" : "Run schedule review"}
        </button>
        {error && <div role="alert" style={styles.error}>{error}</div>}
        {answer && <div role="status" style={styles.answer}><strong>Schedule review</strong><p style={{ whiteSpace: "pre-wrap", margin: "8px 0 0" }}>{answer}</p></div>}
      </section>

      <section style={styles.panel}>
        <div style={styles.kicker}>ASSISTANT 02 · SPECIAL EDUCATION</div>
        <h2 style={styles.panelTitle}>SPED Progress Assistant</h2>
        <p style={styles.body}>Summarize documented progress, compare observations with measurable IEP goal criteria, and identify evidence gaps before drafting progress language.</p>
        <div style={styles.featureGrid}>
          <div><strong>Evidence summaries</strong><span>Organize dated observations and progress measures.</span></div>
          <div><strong>Goal alignment</strong><span>Compare evidence with the wording and criteria of an existing goal.</span></div>
          <div><strong>Progress drafts</strong><span>Draft neutral language that the case manager edits and approves.</span></div>
        </div>
        <div style={styles.grid}>
          <label style={styles.label}>Assigned student
            <select value={selectedStudentId} onChange={e => { setSelectedStudentId(e.target.value); setSpedAnswer(""); setSpedError(""); }} style={styles.input}>
              {accessibleStudents.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}
            </select>
          </label>
          <label style={styles.label}>Review task
            <select value={spedTask} onChange={e => setSpedTask(e.target.value)} style={styles.input}>
              <option value="summary">Summarize progress evidence</option>
              <option value="alignment">Compare evidence to IEP goals</option>
              <option value="draft">Draft progress language</option>
            </select>
          </label>
        </div>
        {!canUseSped && <div style={styles.notice}>This assistant is available to a student's current case manager or an authorized school/district administrator.</div>}
        {canUseSped && !accessibleStudents.length && <div style={styles.notice}>No active student records are currently available to this account at this campus.</div>}
        {selectedSchool && selectedStudent && !spedReady && <div style={styles.notice}><strong>Not enabled yet.</strong> SPED use requires district approval for student-data processing, the AI module entitlement, an approved model, current student assignment, and the global AI switch.</div>}
        <button type="button" disabled={!spedReady || spedLoading} onClick={() => void askSpedAssistant()} style={{ ...styles.primary, opacity: !spedReady || spedLoading ? 0.55 : 1, cursor: !spedReady || spedLoading ? "not-allowed" : "pointer" }}>
          {spedLoading ? "Reviewing progress evidence…" : "Review selected student's progress"}
        </button>
        {spedError && <div role="alert" style={styles.error}>{spedError}</div>}
        {spedAnswer && <div role="status" style={styles.answer}><strong>SPED progress review · Draft only</strong><p style={{ whiteSpace: "pre-wrap", margin: "8px 0 0" }}>{spedAnswer}</p></div>}
        <div style={styles.notice}><strong>Human review required.</strong> The assistant reads only the selected student's active goals and recent progress entries. It redacts direct identifiers, but free-text notes may still contain indirect identifiers. It will not determine eligibility, placement, services, or goal changes, and it never writes directly into an official IEP or progress record.</div>
      </section>

      <p style={styles.footer}>AI is disabled by default. No student records are sent to an AI provider by this page unless the district-specific approval, entitlement, role, and usage controls are all in place.</p>
    </div>
  </main>;
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", background: "#f3f4f6", color: "#172033", padding: "32px 18px" },
  shell: { maxWidth: 1050, margin: "0 auto" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 22 },
  kicker: { color: "#65458a", fontSize: 11, fontWeight: 850, letterSpacing: ".12em" },
  title: { color: "#1f2937", fontSize: 32, margin: "5px 0" },
  subtitle: { color: "#475569", fontSize: 14, lineHeight: 1.6, maxWidth: 760, margin: 0 },
  panel: { background: "#fff", border: "1px solid #dbe2ea", borderRadius: 14, padding: 22, marginBottom: 16, boxShadow: "0 2px 8px rgba(15,23,42,.04)" },
  panelTitle: { color: "#1e293b", fontSize: 22, margin: "5px 0 8px" },
  body: { color: "#475569", fontSize: 14, lineHeight: 1.65, margin: "0 0 16px" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 },
  label: { display: "grid", gap: 6, color: "#334155", fontSize: 13, fontWeight: 700 },
  input: { width: "100%", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", color: "#111827", padding: "10px 12px", font: "inherit" },
  taskDescription: { color: "#64748b", fontSize: 12, margin: "9px 0 14px" },
  primary: { border: 0, borderRadius: 9, background: "#5b4380", color: "#fff", padding: "11px 16px", fontWeight: 750, fontSize: 13 },
  secondary: { border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", color: "#334155", padding: "9px 13px", fontWeight: 700, cursor: "pointer" },
  warning: { background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 9, color: "#9a3412", padding: 12, fontSize: 13, marginBottom: 14 },
  notice: { background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 9, color: "#334155", padding: 12, fontSize: 13, lineHeight: 1.55, margin: "12px 0" },
  error: { background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, color: "#991b1b", padding: 12, marginTop: 12, fontSize: 13 },
  answer: { background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 9, color: "#1e293b", padding: 16, marginTop: 14, lineHeight: 1.6, fontSize: 14 },
  featureGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, margin: "16px 0" },
  footer: { color: "#64748b", fontSize: 12, lineHeight: 1.6, textAlign: "center", margin: "18px 0" },
};
