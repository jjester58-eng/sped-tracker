"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";

export default function Navigation() {
  const supabase = useSupabase();
  const pathname = usePathname();
  const isPublic = pathname === "/" || pathname === "/about" || pathname === "/demo" || pathname === "/login" || pathname.startsWith("/products/");
  const [ready, setReady] = useState(false);
  const [enabledModules, setEnabledModules] = useState<Set<string>>(new Set());
  const [canManageModules, setCanManageModules] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (isPublic) return;
    let active = true;
    const loadAccess = async () => {
      try {
        const { data: userResult } = await supabase.auth.getUser();
        const user = userResult.user;
        if (!user) {
          if (active) { setSignedIn(false); setReady(true); }
          return;
        }
        const [{ data: platformAdmin }, { data: memberships }] = await Promise.all([
          supabase.rpc("is_platform_admin"),
          supabase.from("user_memberships")
            .select("district_id, role, school_id, enabled_modules")
            .eq("user_id", user.id)
            .eq("is_active", true),
        ]);
        const rows = memberships ?? [];
        const districtIds = Array.from(new Set(rows.map((row: any) => row.district_id).filter(Boolean)));
        const districtAdmin = rows.some((row: any) => row.role === "district_admin" && row.school_id === null);
        const manager = Boolean(platformAdmin) || districtAdmin;
        let entitlementQuery = supabase.from("district_module_entitlements").select("district_id, module_key, is_enabled");
        if (!platformAdmin) {
          if (districtIds.length === 0) {
            if (active) { setSignedIn(true); setReady(true); }
            return;
          }
          entitlementQuery = entitlementQuery.in("district_id", districtIds) as any;
        }
        const { data: entitlements } = await entitlementQuery;
        const enabled = new Set<string>();
        (entitlements ?? []).forEach((item: any) => {
          if (!item.is_enabled) return;
          const hasDistrictMembership = rows.some((membership: any) => membership.district_id === item.district_id);
          const hasRoleAccess = rows.some((membership: any) =>
            membership.district_id === item.district_id &&
            ["district_admin", "school_admin"].includes(membership.role)
          );
          const hasAssignedModule = rows.some((membership: any) =>
            membership.district_id === item.district_id &&
            (membership.enabled_modules ?? []).includes(item.module_key)
          );
          if (platformAdmin || (hasDistrictMembership && (hasRoleAccess || hasAssignedModule))) {
            enabled.add(item.module_key);
          }
        });
        if (active) {
          setSignedIn(true);
          setEnabledModules(enabled);
          setCanManageModules(manager);
          setReady(true);
        }
      } catch {
        if (active) { setSignedIn(false); setReady(true); }
      }
    };
    loadAccess();
    return () => { active = false; };
  }, [supabase, isPublic]);

  const scheduling = ready && signedIn && enabledModules.has("scheduling");
  const inclusion = ready && signedIn && enabledModules.has("inclusion");

  if (isPublic) {
    return <header className="site-nav"><div className="site-nav-inner">
      <Link href="/" className="site-brand"><span className="site-brand-mark">✦</span><span>ElevatEd</span></Link>
      <nav className="site-nav-links" aria-label="Main navigation">
        <Link href="/products/students">Students</Link><Link href="/products/scheduling">Scheduling</Link><Link href="/products/inclusion">Inclusion</Link><Link href="/about">About</Link><Link href="/demo">Demo</Link><Link href="/login" className="site-login-link">Login <span aria-hidden="true">↗</span></Link>
      </nav>
    </div></header>;
  }

  return (
    <nav className="nav">
      <div className="nav-inner" style={{ padding: "0.75rem 1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <Link href="/" className="nav-brand" style={{ textDecoration: "none" }}>
            <span className="nav-logo" aria-hidden="true">✦</span>
            <span>ElevatEd</span>
          </Link>
          <div className="nav-links">
            <div className="nav-menu">
              <span className="nav-menu-trigger" tabIndex={0} aria-haspopup="true">Menu <span aria-hidden="true">⌄</span></span>
              <div className="nav-menu-panel">
                {scheduling && <>
                  <div className="nav-submenu">
                    <span className="nav-menu-item nav-submenu-trigger" tabIndex={0}>Scheduler <span aria-hidden="true">›</span></span>
                    <div className="nav-submenu-panel">
                      <Link href="/student-scheduler" className="nav-menu-item">Student Scheduler</Link>
                      <Link href="/course-requests" className="nav-menu-item">Student Course Requests</Link>
                      <Link href="/master-schedule" className="nav-menu-item">Master Schedule</Link>
                      <Link href="/master-grid" className="nav-menu-item">Master Grid (With Teachers)</Link>
                      <Link href="/master-grid-no-teachers" className="nav-menu-item">Master Grid (No Teachers)</Link>
                    </div>
                  </div>
                  <div className="nav-submenu">
                    <span className="nav-menu-item nav-submenu-trigger" tabIndex={0}>Staff Roster <span aria-hidden="true">›</span></span>
                    <div className="nav-submenu-panel">
                      <Link href="/master-staff-roster" className="nav-menu-item">Master Staff Roster</Link>
                      <Link href="/master-roster" className="nav-menu-item">Master Roster and Class Load</Link>
                      <Link href="/teacher-assignments" className="nav-menu-item">Teacher Course Assignment</Link>
                    </div>
                  </div>
                  <div className="nav-menu-divider" />
                  <Link href="/course-offering" className="nav-menu-item">Course Offering</Link>
                  <Link href="/class-count" className="nav-menu-item">Class Count</Link>
                </>}
                {inclusion && <Link href="/inclusion-support" className="nav-menu-item">Inclusion Support</Link>}
                {canManageModules && <><div className="nav-menu-divider" /><Link href="/admin/modules" className="nav-menu-item">District Modules</Link></>}
                {signedIn && <><Link href="/course-selection" className="nav-menu-item">Student Course Selection</Link><Link href="/ai-assistants" className="nav-menu-item">AI Assistants</Link><Link href="/workspace" className="nav-menu-item">Workspace Home</Link><Link href="/admin" className="nav-menu-item">Admin</Link></>}
                <Link href="/admin/login" className="nav-menu-item">{signedIn ? "Account" : "Login"}</Link>
                {!ready && <span className="nav-menu-item" aria-live="polite">Loading access…</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
