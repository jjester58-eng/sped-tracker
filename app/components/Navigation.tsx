"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export default function Navigation() {
  const menuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeMenu() {
      if (!menuRef.current) return;
      menuRef.current.open = false;
      menuRef.current.querySelectorAll("details[open]").forEach(item => {
        item.removeAttribute("open");
      });
    }

    function closeOnOutsideClick(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeMenu();
    }

    // Capture pointer interaction before other page handlers can stop bubbling.
    document.addEventListener("pointerdown", closeOnOutsideClick, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <nav className="nav">
      <div className="nav-inner" style={{ padding: "0.75rem 1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <Link href="/" className="nav-brand" style={{ textDecoration: "none" }}>
            <span className="nav-logo" aria-hidden="true">✦</span>
            <span>SPED Tracker</span>
          </Link>
          <div className="nav-links">
            <details className="nav-menu" ref={menuRef}>
              <summary className="nav-menu-trigger">Menu <span aria-hidden="true">⌄</span></summary>
              <div
                className="nav-menu-panel"
                onClick={(event) => {
                  // Selecting a destination closes the entire menu immediately.
                  if ((event.target as HTMLElement).closest("a")) {
                    if (menuRef.current) {
                      menuRef.current.open = false;
                      menuRef.current.querySelectorAll("details[open]").forEach(item => {
                        item.removeAttribute("open");
                      });
                    }
                  }
                }}
              >
                <details className="nav-submenu">
                  <summary className="nav-menu-item nav-submenu-trigger">Scheduler <span aria-hidden="true">›</span></summary>
                  <div className="nav-submenu-panel">
                    <Link href="/student-scheduler" className="nav-menu-item">Student Scheduler</Link>
                    <Link href="/master-schedule" className="nav-menu-item">Master Schedule</Link>
                    <Link href="/master-grid" className="nav-menu-item">Master Grid (With Teachers)</Link>
                    <Link href="/master-grid-no-teachers" className="nav-menu-item">Master Grid (No Teachers)</Link>
                  </div>
                </details>
                <details className="nav-submenu">
                  <summary className="nav-menu-item nav-submenu-trigger">Staff Roster <span aria-hidden="true">›</span></summary>
                  <div className="nav-submenu-panel">
                    <Link href="/master-staff-roster" className="nav-menu-item">Master Staff Roster</Link>
                    <Link href="/master-roster" className="nav-menu-item">Master Roster and Class Load</Link>
                    <Link href="/teacher-assignments" className="nav-menu-item">Teacher Course Assignment</Link>
                  </div>
                </details>
                <div className="nav-menu-divider" />
                <Link href="/course-offering" className="nav-menu-item">Course Offering</Link>
                <Link href="/class-count" className="nav-menu-item">Class Count</Link>
                <Link href="/inclusion-support" className="nav-menu-item">Inclusion Support</Link>
                <div className="nav-menu-divider" />
                <Link href="/admin" className="nav-menu-item">Admin</Link>
                <Link href="/admin/login" className="nav-menu-item">Login</Link>
              </div>
            </details>
          </div>
        </div>
      </div>
    </nav>
  );
}
