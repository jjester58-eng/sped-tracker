"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type District = { id: string; name: string; slug: string };
type Entitlement = {
  id: string;
  district_id: string;
  module_key: string;
  is_enabled: boolean;
  entitlement_source: string;
  starts_at: string | null;
  ends_at: string | null;
};

const MODULES = [
  { key: "student_management", label: "Student Management", description: "Student records, enrollment, and lifecycle management." },
  { key: "student_portal", label: "Student Portal", description: "Student-facing access to their own information and workflows." },
  { key: "scheduling", label: "Scheduling", description: "Master schedule, student schedules, staff rosters, and course offerings." },
  { key: "course_planning", label: "Course Planning", description: "Student course requests and counselor planning workflows." },
  { key: "case_management", label: "Case Management", description: "IEP goals, case manager workflows, and progress monitoring." },
  { key: "inclusion", label: "Inclusion Support", description: "Inclusion assignments and classroom support tracking." },
  { key: "graduation_tracking", label: "Graduation Tracking", description: "Graduation plans, requirements, and student progress." },
  { key: "data_entry", label: "Progress Data Entry", description: "Assigned staff entry of weekly student progress." },
  { key: "reporting", label: "Reporting", description: "District and campus reporting tools." },
  { key: "ai_assistants", label: "AI Assistants", description: "Optional AI-assisted planning and drafting tools." },
] as const;

export default function DistrictModulesPage() {
  const supabase = useSupabase();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [districts, setDistricts] = useState<District[]>([]);
  const [selectedDistrictId, setSelectedDistrictId] = useState("");
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [authorized, setAuthorized] = useState(false);

  const selectedDistrict = useMemo(
    () => districts.find((district) => district.id === selectedDistrictId) ?? null,
    [districts, selectedDistrictId]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: userResult, error: userError } = await supabase.auth.getUser();
      if (userError || !userResult.user) {
        router.replace("/admin/login");
        return;
      }

      const [{ data: platformAdmin }, { data: memberships, error: membershipError }] = await Promise.all([
        supabase.rpc("is_platform_admin"),
        supabase
          .from("user_memberships")
          .select("district_id, role, school_id")
          .eq("user_id", userResult.user.id)
          .eq("is_active", true),
      ]);

      if (membershipError) throw membershipError;
      const isDistrictAdmin = (memberships ?? []).some(
        (membership: any) => membership.role === "district_admin" && membership.school_id === null
      );
      if (!platformAdmin && !isDistrictAdmin) {
        setAuthorized(false);
        setError("District administrator access is required to manage module entitlements.");
        setLoading(false);
        return;
      }
      setAuthorized(true);

      const { data: districtRows, error: districtError } = await supabase
        .from("districts")
        .select("id, name, slug")
        .order("name");
      if (districtError) throw districtError;

      const accessibleDistricts = platformAdmin
        ? (districtRows ?? [])
        : (districtRows ?? []).filter((district: District) =>
            (memberships ?? []).some((membership: any) =>
              membership.role === "district_admin" &&
              membership.school_id === null &&
              membership.district_id === district.id
            )
          );

      setDistricts(accessibleDistricts as District[]);
      const nextDistrictId = selectedDistrictId && accessibleDistricts.some((d: District) => d.id === selectedDistrictId)
        ? selectedDistrictId
        : accessibleDistricts[0]?.id ?? "";
      setSelectedDistrictId(nextDistrictId);

      if (nextDistrictId) {
        const { data: rows, error: entitlementError } = await supabase
          .from("district_module_entitlements")
          .select("id, district_id, module_key, is_enabled, entitlement_source, starts_at, ends_at")
          .eq("district_id", nextDistrictId)
          .order("module_key");
        if (entitlementError) throw entitlementError;
        setEntitlements((rows ?? []) as Entitlement[]);
      } else {
        setEntitlements([]);
      }
    } catch (err: any) {
      setError(err?.message || "Unable to load district module settings.");
    } finally {
      setLoading(false);
    }
  }, [supabase, router, selectedDistrictId]);

  useEffect(() => {
    load();
  }, [load]);

  const entitlementByKey = useMemo(
    () => new Map(entitlements.map((item) => [item.module_key, item])),
    [entitlements]
  );

  const toggleModule = async (moduleKey: string, enabled: boolean) => {
    const existing = entitlementByKey.get(moduleKey);
    if (!existing || !selectedDistrictId) {
      setError("This module has no entitlement record. Contact the platform administrator before enabling it.");
      return;
    }
    setSavingKey(moduleKey);
    setError(null);
    setNotice(null);
    const { error: updateError } = await supabase
      .from("district_module_entitlements")
      .update({ is_enabled: enabled, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("district_id", selectedDistrictId);
    setSavingKey(null);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setEntitlements((current) =>
      current.map((item) => item.id === existing.id ? { ...item, is_enabled: enabled } : item)
    );
    setNotice(`${MODULES.find((item) => item.key === moduleKey)?.label ?? moduleKey} ${enabled ? "enabled" : "disabled"} for ${selectedDistrict?.name ?? "the district"}.`);
  };

  if (loading) {
    return <main style={{ maxWidth: "70rem", margin: "3rem auto", padding: "1.5rem" }}>Loading district module settings…</main>;
  }

  if (!authorized) {
    return (
      <main style={{ maxWidth: "48rem", margin: "3rem auto", padding: "1.5rem" }}>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 700, marginBottom: "0.75rem" }}>District Modules</h1>
        <p role="alert" style={{ color: "#b91c1c" }}>{error ?? "You are not authorized to view this page."}</p>
        <button onClick={() => router.push("/admin")} style={buttonStyle}>Return to Admin</button>
      </main>
    );
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f8fafc", padding: "2rem 1.25rem" }}>
      <div style={{ maxWidth: "70rem", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
          <div>
            <p style={{ color: "#64748b", fontSize: ".85rem", fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>District Administration</p>
            <h1 style={{ fontSize: "2rem", fontWeight: 750, color: "#0f172a" }}>Module Access</h1>
            <p style={{ color: "#475569", marginTop: ".4rem" }}>Control which ElevatEd modules are licensed and available to each district.</p>
          </div>
          <button onClick={() => router.push("/admin")} style={buttonStyle}>Back to Admin</button>
        </div>

        {error && <p role="alert" style={{ padding: ".8rem 1rem", background: "#fef2f2", color: "#991b1b", borderRadius: ".6rem", marginBottom: "1rem" }}>{error}</p>}
        {notice && <p role="status" style={{ padding: ".8rem 1rem", background: "#f0fdf4", color: "#166534", borderRadius: ".6rem", marginBottom: "1rem" }}>{notice}</p>}

        <section style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: "1rem", padding: "1.25rem", marginBottom: "1.25rem" }}>
          <label htmlFor="district" style={{ display: "block", fontWeight: 650, color: "#334155", marginBottom: ".45rem" }}>District</label>
          <select id="district" value={selectedDistrictId} onChange={(event) => setSelectedDistrictId(event.target.value)} style={{ ...inputStyle, maxWidth: "28rem" }}>
            {districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}
          </select>
          <p style={{ color: "#64748b", fontSize: ".85rem", marginTop: ".55rem" }}>Changes apply at the district level. User roles and campus assignments still determine which records each person can access.</p>
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(19rem, 1fr))", gap: "1rem" }}>
          {MODULES.map((module) => {
            const entitlement = entitlementByKey.get(module.key);
            const enabled = entitlement?.is_enabled ?? false;
            return (
              <article key={module.key} style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: ".9rem", padding: "1.1rem", display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "flex-start" }}>
                <div>
                  <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#0f172a" }}>{module.label}</h2>
                  <p style={{ color: "#64748b", fontSize: ".88rem", marginTop: ".35rem", lineHeight: 1.45 }}>{module.description}</p>
                  <p style={{ color: "#94a3b8", fontSize: ".75rem", marginTop: ".65rem" }}>{entitlement ? `Source: ${entitlement.entitlement_source}` : "No entitlement record"}</p>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: ".45rem", whiteSpace: "nowrap", fontSize: ".85rem", fontWeight: 650, color: enabled ? "#166534" : "#64748b" }}>
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={!entitlement || savingKey !== null}
                    onChange={(event) => toggleModule(module.key, event.target.checked)}
                    aria-label={`${enabled ? "Disable" : "Enable"} ${module.label}`}
                    style={{ width: "1.1rem", height: "1.1rem" }}
                  />
                  {savingKey === module.key ? "Saving…" : enabled ? "Enabled" : "Disabled"}
                </label>
              </article>
            );
          })}
        </section>
        <p style={{ color: "#64748b", fontSize: ".82rem", marginTop: "1.25rem" }}>Module changes are enforced by Supabase row-level security. Hiding a navigation item alone does not grant or revoke data access.</p>
      </div>
    </main>
  );
}

const buttonStyle: React.CSSProperties = {
  border: "1px solid #cbd5e1",
  background: "white",
  color: "#334155",
  borderRadius: ".55rem",
  padding: ".65rem .9rem",
  fontWeight: 650,
  cursor: "pointer",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid #cbd5e1",
  borderRadius: ".55rem",
  padding: ".7rem .8rem",
  color: "#0f172a",
  background: "white",
};
