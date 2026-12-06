"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

type Props = { moduleKey: string; children: React.ReactNode };

export default function ModuleAccessGuard({ moduleKey, children }: Props) {
  const supabase = useSupabase();
  const router = useRouter();
  const [state, setState] = useState<"checking" | "allowed" | "denied">("checking");

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) {
          router.replace("/admin/login");
          return;
        }
        const [{ data: platformAdmin }, { data: memberships, error: membershipError }] = await Promise.all([
          supabase.rpc("is_platform_admin"),
          supabase.from("user_memberships")
            .select("district_id, role, school_id, enabled_modules")
            .eq("user_id", auth.user.id)
            .eq("is_active", true),
        ]);
        if (membershipError) throw membershipError;
        if (platformAdmin) {
          if (active) setState("allowed");
          return;
        }
        const rows = memberships ?? [];
        const districtIds = Array.from(new Set(rows.map((row: any) => row.district_id).filter(Boolean)));
        if (!districtIds.length) {
          if (active) setState("denied");
          return;
        }
        const { data: entitlements, error: entitlementError } = await supabase
          .from("district_module_entitlements")
          .select("district_id, is_enabled")
          .eq("module_key", moduleKey)
          .in("district_id", districtIds);
        if (entitlementError) throw entitlementError;
        const enabledDistricts = new Set((entitlements ?? []).filter((item: any) => item.is_enabled).map((item: any) => item.district_id));
        const allowed = rows.some((row: any) =>
          enabledDistricts.has(row.district_id) &&
          (["district_admin", "school_admin"].includes(row.role) ||
            (row.enabled_modules ?? []).includes(moduleKey) ||
            (row.enabled_modules ?? []).includes("*"))
        );
        if (active) setState(allowed ? "allowed" : "denied");
      } catch {
        if (active) setState("denied");
      }
    };
    check();
    return () => { active = false; };
  }, [supabase, router, moduleKey]);

  if (state === "checking") {
    return <main style={{ maxWidth: "48rem", margin: "4rem auto", padding: "1.5rem", color: "#64748b" }}>Checking module access…</main>;
  }
  if (state === "denied") {
    return (
      <main style={{ maxWidth: "48rem", margin: "4rem auto", padding: "1.5rem" }}>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a" }}>Module unavailable</h1>
        <p style={{ color: "#475569", marginTop: ".5rem" }}>Your account does not currently have access to this ElevatEd module. Contact your district administrator if you believe this is an error.</p>
        <button onClick={() => router.push("/")} style={{ marginTop: "1rem", border: "1px solid #cbd5e1", borderRadius: ".5rem", padding: ".6rem .9rem", background: "white", cursor: "pointer" }}>Return home</button>
      </main>
    );
  }
  return <>{children}</>;
}
