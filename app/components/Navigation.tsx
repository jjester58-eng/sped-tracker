import Link from "next/link";

export default function Navigation() {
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
                <Link href="/demo" className="nav-menu-item">Interactive Demo Home</Link>\n                <Link href="/demo/student-data-entry" className="nav-menu-item">Student Data Entry</Link>\n                <Link href="/demo/case-manager" className="nav-menu-item">Case Manager</Link>
                <div className="nav-menu-divider" />
                <div className="nav-submenu">
                  <span className="nav-menu-item nav-submenu-trigger" tabIndex={0}>Scheduler <span aria-hidden="true">›</span></span>
                  <div className="nav-submenu-panel">
                    <Link href="/demo/student-scheduler" className="nav-menu-item">Student Scheduler</Link>
                    <Link href="/demo/master-schedule" className="nav-menu-item">Master Schedule</Link>
                    <Link href="/demo/master-grid" className="nav-menu-item">Master Grid (With Teachers)</Link>
                    <Link href="/demo/master-grid-no-teachers" className="nav-menu-item">Master Grid (No Teachers)</Link>
                  </div>
                </div>
                <div className="nav-submenu">
                  <span className="nav-menu-item nav-submenu-trigger" tabIndex={0}>Staff Roster <span aria-hidden="true">›</span></span>
                  <div className="nav-submenu-panel">
                    <Link href="/demo/master-staff-roster" className="nav-menu-item">Master Staff Roster</Link>
                    <Link href="/demo/master-roster" className="nav-menu-item">Master Roster and Class Load</Link>
                    <Link href="/demo/teacher-assignments" className="nav-menu-item">Teacher Course Assignment</Link>
                  </div>
                </div>
                <div className="nav-menu-divider" />
                <Link href="/demo/course-offering" className="nav-menu-item">Course Offering</Link>
                <Link href="/demo/class-count" className="nav-menu-item">Class Count</Link>
                <Link href="/demo/inclusion-support" className="nav-menu-item">Inclusion Support</Link>
                <div className="nav-menu-divider" />
                <Link href="/demo/admin" className="nav-menu-item">Platform Administration</Link>
                <Link href="/demo/admin" className="nav-menu-item">School Admin</Link>
                <Link href="/admin/login" className="nav-menu-item">Login</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
