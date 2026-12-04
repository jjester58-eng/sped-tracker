"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type District = { id: string; name: string; slug: string };
type School = { id: string; district_id: string; name: string; master_schedule_published: boolean; is_active: boolean };
type Profile = { user_id: string; email: string; display_name: string | null };

const MODULES = [
  { id: "student_data", label: "Student Data Entry (assigned students only)" },
  { id: "case_management", label: "Case Manager Tools" },
  { id: "scheduler", label: "Student / Master Scheduler" },
  { id: "course_planning", label: "Student Course Planning & Counselor Review" },
  { id: "inclusion", label: "Inclusion Support" },
];

export default function PlatformAdminPage() {
  const supabase = useSupabase();
  const db = supabase as any;
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [districts, setDistricts] = useState<District[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [districtId, setDistrictId] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [districtName, setDistrictName] = useState("");
  const [selectedSchool, setSelectedSchool] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [role, setRole] = useState("data_entry");
  const [modules, setModules] = useState<string[]>(["student_data"]);

  const refresh = useCallback(async () => {
    const [d, s, p] = await Promise.all([
      db.from("districts").select("id,name,slug").order("name"),
      db.from("schools").select("id,district_id,name,master_schedule_published,is_active").order("name"),
      db.from("user_profiles").select("user_id,email,display_name").order("email"),
    ]);
    if (d.error) throw d.error;
    if (s.error) throw s.error;
    if (p.error) throw p.error;
    setDistricts(d.data || []);
    setSchools(s.data || []);
    setProfiles(p.data || []);
    if (!districtId && d.data?.[0]) setDistrictId(d.data[0].id);
    if (!selectedSchool && s.data?.[0]) setSelectedSchool(s.data[0].id);
  }, [db, districtId, selectedSchool]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) { router.replace("/admin/login"); return; }
        const { data, error: authError } = await db.rpc("is_platform_admin");
        if (authError || data !== true) { router.replace("/"); return; }
        if (active) {
          setAuthorized(true);
          await refresh();
        }
      } catch (e: any) {
        if (active) setError(e?.message || "Unable to load platform administration.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [supabase, router, refresh]);

  const createDistrict = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const slug = districtName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    try {
      const { error } = await db.from("districts").insert({ name: districtName.trim(), slug });
      if (error) throw error;
      setDistrictName(""); setNotice("District created."); await refresh();
    } catch (e: any) { setError(e?.message || "Could not create district."); }
    finally { setBusy(false); }
  };

  const createSchool = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db.from("schools").insert({ district_id: districtId, name: schoolName.trim() });
      if (error) throw error;
      setSchoolName(""); setNotice("School created. It remains unpublished until you publish its master schedule."); await refresh();
    } catch (e: any) { setError(e?.message || "Could not create school."); }
    finally { setBusy(false); }
  };

  const assignMembership = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const school = schools.find(x => x.id === selectedSchool);
    if (!school || !selectedUser) { setError("Choose a school and a registered user."); setBusy(false); return; }
    try {
      const { error } = await db.from("user_memberships").insert({
        user_id: selectedUser, district_id: school.district_id, school_id: school.id,
        role, enabled_modules: role === "school_admin" || role === "district_admin" ? ["*"] : modules, is_active: true,
      });
      if (error) throw error;
      setNotice("School access assigned."); await refresh();
    } catch (e: any) { setError(e?.message || "Could not assign school access."); }
    finally { setBusy(false); }
  };

  const togglePublished = async (school: School) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db.from("schools").update({ master_schedule_published: !school.master_schedule_published }).eq("id", school.id);
      if (error) throw error;
      setNotice(school.master_schedule_published ? "Master schedule unpublished." : "Master schedule published."); await refresh();
    } catch (e: any) { setError(e?.message || "Could not update publication status."); }
    finally { setBusy(false); }
  };

  const toggleModule = (id: string) => setModules(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);

  if (loading) return <main style={{ padding: 32 }}>Loading ElevatEd platform administration…</main>;
  if (!authorized) return null;

  const panel: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20, color: "#172033" };
  const field: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 8, marginTop: 6, color: "#172033", background: "#fff" };
  const action: React.CSSProperties = { padding: "10px 14px", borderRadius: 8, background: "#4f46e5", color: "#fff", border: 0, fontWeight: 600, cursor: "pointer" };

  return (
    <main style={{ maxWidth: 1180, margin: "0 auto", padding: "28px 18px 60px", color: "#172033" }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ color: "#6366f1", fontWeight: 700, letterSpacing: 1, fontSize: 12 }}>PLATFORM CONTROL CENTER</p>
        <h1 style={{ fontSize: 32, fontWeight: 750, margin: "4px 0" }}>ElevatEd Administration</h1>
        <p style={{ color: "#64748b" }}>Manage districts, schools, school access, and schedule publication.</p>
      </header>
      {error && <p role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: 12, borderRadius: 8 }}>{error}</p>}
      {notice && <p role="status" style={{ background: "#ecfdf5", color: "#065f46", padding: 12, borderRadius: 8 }}>{notice}</p>}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 16, marginBottom: 20 }}>
        <form onSubmit={createDistrict} style={panel}>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>Add a district</h2>
          <label>District name<input required value={districtName} onChange={e => setDistrictName(e.target.value)} style={field} placeholder="District name" /></label>
          <button disabled={busy} style={{ ...action, marginTop: 12 }}>Create district</button>
        </form>
        <form onSubmit={createSchool} style={panel}>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>Add a school</h2>
          <label>District<select required value={districtId} onChange={e => setDistrictId(e.target.value)} style={field}>
            <option value="">Choose district</option>{districts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></label>
          <label>School / campus name<input required value={schoolName} onChange={e => setSchoolName(e.target.value)} style={field} placeholder="High School, Middle School…" /></label>
          <button disabled={busy || !districtId} style={{ ...action, marginTop: 12 }}>Create school</button>
        </form>
      </section>
      <section style={{ ...panel, marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>Schools and publication</h2>
        {schools.length === 0 ? <p style={{ color: "#64748b" }}>No schools have been added yet. Add the first campus above.</p> :
          <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th align="left">School</th><th align="left">District</th><th align="left">Master schedule</th><th /></tr></thead>
            <tbody>{schools.map(s => <tr key={s.id} style={{ borderTop: "1px solid #e2e8f0" }}>
              <td style={{ padding: 12 }}>{s.name}</td><td>{districts.find(d => d.id === s.district_id)?.name || "—"}</td>
              <td>{s.master_schedule_published ? "Published" : "Hidden"}</td>
              <td align="right"><button disabled={busy} onClick={() => togglePublished(s)} style={{ ...action, background: s.master_schedule_published ? "#475569" : "#047857" }}>{s.master_schedule_published ? "Unpublish" : "Publish"}</button></td>
            </tr>)}</tbody>
          </table></div>}
      </section>
      <section style={panel}>
        <h2 style={{ fontSize: 18, fontWeight: 700 }}>Assign school access</h2>
        <p style={{ color: "#64748b", margin: "4px 0 14px" }}>Users must first register through the approved sign-in process. Only registered accounts appear here.</p>
        {profiles.length === 0 ? <p style={{ color: "#92400e" }}>No user accounts have registered yet. Invite the two platform administrators through Supabase Authentication before assigning campus users.</p> : null}
        <form onSubmit={assignMembership} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, alignItems: "end" }}>
          <label>User<select value={selectedUser} onChange={e => setSelectedUser(e.target.value)} style={field} required><option value="">Choose user</option>{profiles.map(p => <option key={p.user_id} value={p.user_id}>{p.display_name || p.email} — {p.email}</option>)}</select></label>
          <label>School<select value={selectedSchool} onChange={e => setSelectedSchool(e.target.value)} style={field} required><option value="">Choose school</option>{schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Role<select value={role} onChange={e => { const nextRole = e.target.value; setRole(nextRole); setModules(nextRole === "case_manager" ? ["student_data", "case_management"] : nextRole === "counselor" ? ["course_planning"] : nextRole === "scheduler" ? ["scheduler"] : nextRole === "inclusion_support" ? ["inclusion"] : nextRole === "viewer" ? ["scheduler"] : ["student_data"]); }} style={field}><option value="school_admin">School administrator</option><option value="case_manager">Case manager</option><option value="counselor">Counselor / course planning</option><option value="teacher">Teacher</option><option value="paraprofessional">Paraprofessional</option><option value="data_entry">Data entry staff</option><option value="scheduler">Scheduler</option><option value="inclusion_support">Inclusion support</option><option value="viewer">Viewer</option></select></label>
          <button disabled={busy || !profiles.length || !schools.length} style={action}>Assign access</button>
        </form>
        {role !== "school_admin" && role !== "district_admin" && <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 16 }}>
          {MODULES.map(m => <label key={m.id} style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={modules.includes(m.id)} onChange={() => toggleModule(m.id)} />{m.label}</label>)}
        </div>}
      </section>
    </main>
  );
}
