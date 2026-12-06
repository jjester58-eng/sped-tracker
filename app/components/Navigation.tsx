'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Navigation() {
  const pathname = usePathname();
  const isDemo = pathname === "/demo" || pathname.startsWith("/demo/");
  return (
    <nav className="nav">
      <div className="nav-inner" style={{ padding: "0.75rem 1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <Link href="/" className="nav-brand" style={{ textDecoration: "none" }}>
            <span className="nav-logo" aria-hidden="true">✦</span>
            <span>ElevatEd</span>
          </Link>
          {isDemo ? (
            <div className="nav-links">
              <Link href="/demo" className="nav-link">Demo workspace</Link>
              <Link href="/" className="nav-link">Exit demo</Link>
            </div>
          ) : (
            <div className="nav-links">
              <div className="nav-menu">
                <span className="nav-menu-trigger" tabIndex={0} aria-haspopup="true">Menu <span aria-hidden="true">⌄</span></span>
                <div className="nav-menu-panel">
                  <div className="nav-submenu">
                    <span className="nav-menu-item nav-submenu-trigger" tabIndex={0}>Scheduler <span aria-hidden="true">›</span></span>
                    <div className="nav-submenu-panel">
                      <Link href="/student-scheduler" className="nav-menu-item">Student Scheduler</Link>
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
                  <Link href="/inclusion-support" className="nav-menu-item">Inclusion Support</Link>
                  <div className="nav-menu-divider" />
                  <Link href="/admin" className="nav-menu-item">Admin</Link>
                  <Link href="/admin/login" className="nav-menu-item">Login</Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
