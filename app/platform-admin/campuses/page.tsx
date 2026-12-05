"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSupabase } from "@/lib/useSupabase";

type District = { id: string; name: string; slug: string };
type SchoolType = "high_school" | "ninth_grade_center" | "junior_high" | "middle_school" | "intermediate" | "elementary" | "alternative" | "other";
type School = { id: string; district_id: string; name: string; school_code: string | null; school_type: SchoolType; timezone: string; is_active: boolean; master_schedule_published: boolean };
type ScheduleModel = "block" | "traditional" | "hybrid" | "custom";
type ScheduleConfig = { id?: string; school_id: string; school_year: string; schedule_model: ScheduleModel; cycle_days: number; periods_per_day: number; periods_per_cycle: number; max_student_courses_per_cycle: number | null; rotation_labels: string[]; is_active: boolean };

const schoolTypes: { value: SchoolType; label: string }[] = [
  { value: "high_school", label: "High School" }, { value: "ninth_grade_center", label: "Ninth Grade Center" },
  { value: "junior_high", label: "Junior High" }, { value: "middle_school", label: "Middle School" },
  { value: "intermediate", label: "Intermediate" }, { value: "elementary", label: "Elementary" },
  { value: "alternative", label: "Alternative Campus" }, { value: "other", label: "Other" },
];
const scheduleModels: { value: ScheduleModel; label: string; help: string }[] = [
  { value: "block", label: "Block", help: "A/B or another multi-day rotation" },
  { value: "traditional", label: "Traditional", help: "A daily period schedule" },
  { value: "hybrid", label: "Hybrid", help: "A combination of daily and rotating periods" },
  { value: "custom", label: "Custom", help: "A campus-specific cycle" },
];
const defaultConfig = (schoolId: string, year: string, schoolType?: SchoolType): ScheduleConfig => {
  const isBlockCampus = schoolType === "high_school" || schoolType === "ninth_grade_center";
  return {
    school_id: schoolId, school_year: year, schedule_model: isBlockCampus ? "block" : "traditional",
    cycle_days: isBlockCampus ? 2 : 1, periods_per_day: isBlockCampus ? 4 : 7,
    periods_per_cycle: isBlockCampus ? 8 : 7, max_student_courses_per_cycle: null,
    rotation_labels: isBlockCampus ? ["A", "B"] : ["Daily"], is_active: true,
  };
};

export default function DistrictCampusAdministrationPage() {
  const supabase = useSupabase();
  const db = supabase as any;
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [districts, setDistricts] = useState<District[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [districtId, setDistrictId] = useState("");
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [schoolYear, setSchoolYear] = useState("2026-2027");
  const [config, setConfig] = useState<ScheduleConfig | null>(null);
  const [configExists, setConfigExists] = useState(false);
  const [campusName, setCampusName] = useState("");
  const [campusCode, setCampusCode] = useState("");
  const [campusType, setCampusType] = useState<SchoolType>("high_school");
  const [campusTimezone, setCampusTimezone] = useState("America/Chicago");
  const [editingCampus, setEditingCampus] = useState(false);

  const selectedSchool = useMemo(() => schools.find((school) => school.id === selectedSchoolId) || null, [schools, selectedSchoolId]);
  const visibleSchools = useMemo(() => schools.filter((school) => !districtId || school.district_id === districtId), [schools, districtId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [districtResult, schoolResult] = await Promise.all([
        db.from("districts").select("id,name,slug").order("name"),
        db.from("schools").select("id,district_id,name,school_code,school_type,timezone,is_active,master_schedule_published").order("name"),
      ]);
      if (districtResult.error) throw districtResult.error;
      if (schoolResult.error) throw schoolResult.error;
      const nextDistricts = (districtResult.data || []) as District[];
      const nextSchools = (schoolResult.data || []) as School[];
      setDistricts(nextDistricts);
      setSchools(nextSchools);
      setDistrictId((current) => current || nextDistricts[0]?.id || "");
      setSelectedSchoolId((current) => nextSchools.some((school) => school.id === current) ? current : nextSchools[0]?.id || "");
      if (!nextDistricts.length) setError("No districts are available to this account. Ask a district or platform administrator to assign your access.");
    } catch (cause: any) {
      setError(cause?.message || "Unable to load district and campus records. Your account may not have administration access.");
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: { user }, error: sessionError } = await supabase.auth.getUser();
        if (sessionError || !user) { router.replace("/login?next=/platform-admin/campuses"); return; }
        const [platformAdminResult, membershipsResult] = await Promise.all([
          db.rpc("is_platform_admin"),
          db.from("user_memberships").select("role").eq("user_id", user.id).eq("is_active", true),
        ]);
        const allowedRoles = new Set(["district_admin", "school_admin", "scheduler"]);
        const hasCampusAdminRole = (membershipsResult.data || []).some((membership: { role: string }) => allowedRoles.has(membership.role));
        if (platformAdminResult.data !== true && !hasCampusAdminRole) {
          router.replace("/"); return;
        }
        if (membershipsResult.error && platformAdminResult.data !== true) { router.replace("/"); return; }
        if (active) await refresh();
      } catch {
        if (active) setError("Unable to verify your sign-in. Please sign in again.");
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => { active = false; };
  }, [supabase, router, refresh]);

  const loadScheduleConfig = useCallback(async () => {
    if (!selectedSchoolId || !schoolYear.trim()) { setConfig(null); setConfigExists(false); return; }
    setError("");
    const { data, error: queryError } = await db.from("school_schedule_configs")
      .select("id,school_id,school_year,schedule_model,cycle_days,periods_per_day,periods_per_cycle,max_student_courses_per_cycle,rotation_labels,is_active")
      .eq("school_id", selectedSchoolId).eq("school_year", schoolYear.trim()).maybeSingle();
    if (queryError) {
      setError(queryError.message || "Unable to load schedule settings.");
      setConfig(null); setConfigExists(false); return;
    }
    if (data) {
      setConfig(data as ScheduleConfig); setConfigExists(true);
    } else {
      setConfig(defaultConfig(selectedSchoolId, schoolYear.trim(), selectedSchool?.school_type)); setConfigExists(false);
    }
  }, [db, selectedSchoolId, schoolYear, selectedSchool]);

  useEffect(() => {
    if (districtId && !visibleSchools.some((school) => school.id === selectedSchoolId)) {
      setSelectedSchoolId(visibleSchools[0]?.id || "");
    }
  }, [districtId, visibleSchools, selectedSchoolId]);

  useEffect(() => { if (!checking) loadScheduleConfig(); }, [checking, loadScheduleConfig]);

  const addCampus = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!districtId || !campusName.trim()) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const { data, error: insertError } = await db.from("schools").insert({
        district_id: districtId, name: campusName.trim(), school_code: campusCode.trim() || null,
        school_type: campusType, timezone: campusTimezone, is_active: true,
      }).select("id,district_id,name,school_code,school_type,timezone,is_active,master_schedule_published").single();
      if (insertError) throw insertError;
      setCampusName(""); setCampusCode(""); setSelectedSchoolId(data.id);
      setNotice("Campus created. Add its schedule configuration for each school year below.");
      await refresh();
      setSelectedSchoolId(data.id);
    } catch (cause: any) {
      setError(cause?.message || "Could not create campus. Check your district administrator permissions.");
    } finally { setSaving(false); }
  };

  const beginEdit = (school: School) => {
    setSelectedSchoolId(school.id); setDistrictId(school.district_id);
    setCampusName(school.name); setCampusCode(school.school_code || "");
    setCampusType(school.school_type || "other"); setCampusTimezone(school.timezone || "America/Chicago");
    setEditingCampus(true); setNotice(""); setError("");
  };

  const saveCampus = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSchool || !campusName.trim()) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const { error: updateError } = await db.from("schools").update({
        name: campusName.trim(), school_code: campusCode.trim() || null,
        school_type: campusType, timezone: campusTimezone,
      }).eq("id", selectedSchool.id);
      if (updateError) throw updateError;
      setEditingCampus(false); setNotice("Campus details saved."); await refresh();
    } catch (cause: any) {
      setError(cause?.message || "Could not save campus details. Check your district administrator permissions.");
    } finally { setSaving(false); }
  };

  const setActive = async (school: School) => {
    const nextActive = !school.is_active;
    if (!window.confirm(nextActive ? `Reactivate ${school.name}?` : `Deactivate ${school.name}? Existing student and schedule records will be retained.`)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const { error: updateError } = await db.from("schools").update({ is_active: nextActive }).eq("id", school.id);
      if (updateError) throw updateError;
      setNotice(nextActive ? "Campus reactivated." : "Campus deactivated. Historical records were not deleted.");
      await refresh();
    } catch (cause: any) { setError(cause?.message || "Could not update campus status."); }
    finally { setSaving(false); }
  };

  const updateConfig = (patch: Partial<ScheduleConfig>) => setConfig((current) => current ? { ...current, ...patch } : current);

  const changeModel = (model: ScheduleModel) => {
    if (!config) return;
    const defaults = model === "block"
      ? { cycle_days: 2, periods_per_day: 4, periods_per_cycle: 8, rotation_labels: ["A", "B"] }
      : model === "traditional"
        ? { cycle_days: 1, periods_per_day: 7, periods_per_cycle: 7, rotation_labels: ["Daily"] }
        : { cycle_days: config.cycle_days, periods_per_day: config.periods_per_day, periods_per_cycle: config.periods_per_cycle, rotation_labels: config.rotation_labels };
    updateConfig({ schedule_model: model, ...defaults });
  };

  const saveConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!config || !selectedSchoolId || !schoolYear.trim()) return;
    if (config.cycle_days < 1 || config.periods_per_day < 1 || config.periods_per_cycle < 1) {
      setError("Cycle days and period counts must all be at least 1."); return;
    }
    if (config.schedule_model === "traditional" && config.cycle_days !== 1) {
      setError("Traditional schedules use a one-day cycle."); return;
    }
    if (config.rotation_labels.length !== config.cycle_days || config.rotation_labels.some((label) => !label.trim())) {
      setError("Enter exactly one non-empty rotation label for each day in the schedule cycle."); return;
    }
    if (config.max_student_courses_per_cycle !== null && config.max_student_courses_per_cycle > config.periods_per_cycle) {
      setError("The maximum student course count cannot exceed the periods in a full cycle."); return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = {
        school_id: selectedSchoolId, school_year: schoolYear.trim(), schedule_model: config.schedule_model,
        cycle_days: config.cycle_days, periods_per_day: config.periods_per_day,
        periods_per_cycle: config.periods_per_cycle,
        max_student_courses_per_cycle: config.max_student_courses_per_cycle,
        rotation_labels: config.rotation_labels, is_active: config.is_active,
      };
      const { error: upsertError } = await db.from("school_schedule_configs").upsert(payload, { onConflict: "school_id,school_year" });
      if (upsertError) throw upsertError;
      setNotice("Schedule configuration saved for " + schoolYear + ".");
      await loadScheduleConfig();
    } catch (cause: any) {
      setError(cause?.message || "Could not save schedule configuration. Check your campus or district administrator permissions.");
    } finally { setSaving(false); }
  };

  if (checking) return <main className="theme-page" style={{ padding: 32 }}>Checking your sign-in…</main>;

  const panel: React.CSSProperties = { background: "#393542", border: "1px solid #514a5b", borderRadius: 14, padding: 20, color: "#f2eff4" };
  const field: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #777080", borderRadius: 8, marginTop: 6, color: "#292731", background: "#fff", colorScheme: "light" };
  const button: React.CSSProperties = { padding: "10px 14px", borderRadius: 8, background: "#8064a8", color: "#fff", border: 0, fontWeight: 700, cursor: "pointer" };
  const muted: React.CSSProperties = { color: "#c2bacb", fontSize: 13 };

  return (
    <main className="theme-page" style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 18px 60px" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 22 }}>
        <div><p style={{ color: "#c4a9e2", fontWeight: 800, letterSpacing: 1, fontSize: 12, margin: 0 }}>DISTRICT OPERATIONS</p>
          <h1 style={{ fontSize: 32, fontWeight: 800, margin: "5px 0", color: "#f2eff4" }}>District & Campus Administration</h1>
          <p style={muted}>Manage campus identity, school type, and schedule structure by school year.</p></div>
        <Link href="/platform-admin" style={{ color: "#dfc9f3", fontWeight: 700, textDecoration: "none" }}>← Platform administration</Link>
      </header>

      {error && <div role="alert" style={{ background: "#4a292e", color: "#ffd8dc", border: "1px solid #87525b", padding: 12, borderRadius: 9, marginBottom: 14 }}>{error}</div>}
      {notice && <div role="status" style={{ background: "#263e35", color: "#d7f4e4", border: "1px solid #547a66", padding: 12, borderRadius: 9, marginBottom: 14 }}>{notice}</div>}

      <section style={{ display: "grid", gridTemplateColumns: "minmax(220px, .8fr) minmax(320px, 1.2fr)", gap: 16, marginBottom: 18 }}>
        <div style={panel}>
          <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>District access</h2>
          <label>District<select style={field} value={districtId} onChange={(e) => { setDistrictId(e.target.value); setSelectedSchoolId(""); setEditingCampus(false); }}>
            <option value="">Choose district</option>{districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}
          </select></label>
          <p style={{ ...muted, marginBottom: 0 }}>Only districts permitted by your signed-in account's database access rules appear here.</p>
        </div>
        <form onSubmit={editingCampus ? saveCampus : addCampus} style={panel}>
          <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>{editingCampus ? "Edit campus" : "Add a campus"}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
            <label>Campus name<input required style={field} value={campusName} onChange={(e) => setCampusName(e.target.value)} placeholder="e.g. High School" /></label>
            <label>Campus code<input style={field} value={campusCode} onChange={(e) => setCampusCode(e.target.value)} placeholder="e.g. WHS" /></label>
            <label>Campus type<select style={field} value={campusType} onChange={(e) => setCampusType(e.target.value as SchoolType)}>{schoolTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label>
            <label>Time zone<select style={field} value={campusTimezone} onChange={(e) => setCampusTimezone(e.target.value)}><option value="America/Chicago">Central</option><option value="America/Denver">Mountain</option><option value="America/New_York">Eastern</option><option value="America/Los_Angeles">Pacific</option><option value="America/Phoenix">Arizona</option><option value="Pacific/Honolulu">Hawaii</option></select></label>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button type="submit" disabled={saving || !districtId || !campusName.trim()} style={{ ...button, opacity: saving ? .65 : 1 }}>{saving ? "Saving…" : editingCampus ? "Save campus" : "Create campus"}</button>
            {editingCampus && <button type="button" onClick={() => { setEditingCampus(false); setCampusName(""); setCampusCode(""); }} style={{ ...button, background: "#5b5364" }}>Cancel edit</button>}
          </div>
        </form>
      </section>

      <section style={{ ...panel, marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div><h2 style={{ fontSize: 18, margin: 0 }}>Campuses</h2><p style={{ ...muted, margin: "4px 0 0" }}>{visibleSchools.length} campus record(s) in the selected district</p></div>
          <button onClick={() => refresh()} disabled={loading || saving} style={{ ...button, background: "#5b5364" }}>Refresh</button>
        </div>
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead><tr style={{ color: "#c7bdd1", textAlign: "left" }}><th style={{ padding: 10 }}>Campus</th><th>Code</th><th>Type</th><th>Status</th><th>Schedule</th><th /></tr></thead>
            <tbody>{visibleSchools.map((school) => <tr key={school.id} style={{ borderTop: "1px solid #514a5b" }}>
              <td style={{ padding: 10, color: "#f2eff4" }}>{school.name}</td><td style={{ color: "#ddd5e6" }}>{school.school_code || "—"}</td>
              <td style={{ color: "#ddd5e6" }}>{schoolTypes.find((type) => type.value === school.school_type)?.label || "Other"}</td>
              <td><span style={{ color: school.is_active ? "#b9e4c7" : "#e9b5ba" }}>{school.is_active ? "Active" : "Inactive"}</span></td>
              <td style={{ color: "#ddd5e6" }}>{school.master_schedule_published ? "Published" : "Not published"}</td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}><button onClick={() => beginEdit(school)} style={{ ...button, padding: "7px 10px", marginRight: 6 }}>Edit</button><button disabled={saving} onClick={() => setActive(school)} style={{ ...button, padding: "7px 10px", background: school.is_active ? "#76565d" : "#426e56" }}>{school.is_active ? "Deactivate" : "Reactivate"}</button></td>
            </tr>)}
            {!visibleSchools.length && <tr><td colSpan={6} style={{ padding: 18, color: "#c2bacb" }}>No campuses in this district yet.</td></tr>}</tbody>
          </table>
        </div>
      </section>

      <section style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 14, alignItems: "end", flexWrap: "wrap" }}>
          <div><h2 style={{ fontSize: 18, margin: 0 }}>Campus schedule configuration</h2><p style={{ ...muted, margin: "4px 0 0" }}>Each campus can use a different schedule model, period count, and rotation for each school year.</p></div>
          <label style={{ minWidth: 160 }}>School year<input style={field} value={schoolYear} onChange={(e) => setSchoolYear(e.target.value)} placeholder="2026-2027" /></label>
        </div>
        {!selectedSchool ? <p style={{ ...muted, marginTop: 18 }}>Select a campus above to configure its schedule.</p> : !config ? <p style={{ ...muted, marginTop: 18 }}>Loading schedule configuration…</p> : (
          <form onSubmit={saveConfig} style={{ marginTop: 18 }}>
            <p style={{ color: "#e4d6f1", fontWeight: 700, margin: "0 0 12px" }}>{selectedSchool.name} · {schoolYear}</p>
            {!configExists && <p style={{ ...muted, margin: "0 0 12px" }}>{selectedSchool.school_type === "high_school" || selectedSchool.school_type === "ninth_grade_center" ? "Block schedule is preselected based on the campus type. Confirm the periods and rotation before saving." : selectedSchool.school_type === "junior_high" ? "Traditional schedule is preselected. Confirm whether this campus uses 7 or 8 periods per day before saving." : "Starting values are suggestions only. Confirm this campus’s schedule structure before saving."}</p>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
              <label>Schedule model<select style={field} value={config.schedule_model} onChange={(e) => changeModel(e.target.value as ScheduleModel)}>{scheduleModels.map((model) => <option key={model.value} value={model.value}>{model.label}</option>)}</select><span style={muted}>{scheduleModels.find((model) => model.value === config.schedule_model)?.help}</span></label>
              <label>Days in cycle<input type="number" min="1" max="14" style={field} value={config.cycle_days} onChange={(e) => updateConfig({ cycle_days: Number(e.target.value) })} /></label>
              <label>Periods per day<input type="number" min="1" max="16" style={field} value={config.periods_per_day} onChange={(e) => updateConfig({ periods_per_day: Number(e.target.value) })} /></label>
              <label>Periods per full cycle<input type="number" min="1" max="32" style={field} value={config.periods_per_cycle} onChange={(e) => updateConfig({ periods_per_cycle: Number(e.target.value) })} /></label>
              <label>Maximum student courses per cycle (optional)<input type="number" min="1" max="32" style={field} value={config.max_student_courses_per_cycle ?? ""} onChange={(e) => updateConfig({ max_student_courses_per_cycle: e.target.value ? Number(e.target.value) : null })} placeholder="No limit set" /></label>
              <label>Rotation labels<input style={field} value={config.rotation_labels.join(", ")} onChange={(e) => updateConfig({ rotation_labels: e.target.value.split(",").map((label) => label.trim()).filter(Boolean) })} placeholder="A, B" /></label>
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 14, color: "#e5ddec" }}><input type="checkbox" checked={config.is_active} onChange={(e) => updateConfig({ is_active: e.target.checked })} /> This schedule configuration is active</label>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
              <button type="submit" disabled={saving || !schoolYear.trim()} style={{ ...button, opacity: saving ? .65 : 1 }}>{saving ? "Saving…" : configExists ? "Update schedule settings" : "Create schedule settings"}</button>
              <span style={muted}>{configExists ? "Existing configuration loaded." : "No configuration exists for this campus and school year yet."}</span>
            </div>
          </form>
        )}
      </section>
      <p style={{ ...muted, marginTop: 18 }}>Campus deactivation preserves historical records. Schedule settings are versioned by school year; changing one year does not overwrite another.</p>
    </main>
  );
}
