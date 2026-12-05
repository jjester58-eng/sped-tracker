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
            <Link href="/dashboard" className="nav-menu-trigger" style={{textDecoration:"none"}}>Workspace</Link>
            <div className="nav-menu">
              <span className="nav-menu-trigger" tabIndex={0} aria-haspopup="true">Menu <span aria-hidden="true">⌄</span></span>
              <div className="nav-menu-panel">
                <div className="nav-submenu">
                  <span className="nav-menu-item nav-submenu-trigger" tabIndex={0}>Scheduler <span aria-hidden="true">›</span></span>
                  <div className="nav-submenu-panel">
                    <Link href="/student-scheduler" className="nav-menu-item">Student Schedule Lookup</Link>
                    <Link href="/student/login" className="nav-menu-item">Student Course Selection Login</Link>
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
                <Link href="/students" className="nav-menu-item">Student Management</Link>
                <Link href="/graduation" className="nav-menu-item">Graduation Requirements</Link>
                <Link href="/course-offering" className="nav-menu-item">Course Offering</Link>
                <Link href="/course-selection-admin" className="nav-menu-item">Course Selection Administration</Link>
                <Link href="/class-count" className="nav-menu-item">Class Count</Link>
                <Link href="/inclusion-support" className="nav-menu-item">Inclusion Support</Link>
                <div className="nav-menu-divider" />
                <Link href="/platform-admin" className="nav-menu-item">Platform Administration</Link>
                <Link href="/staff-assignments" className="nav-menu-item">Staff & Student Assignments</Link>
                <Link href="/admin" className="nav-menu-item">School Admin</Link>
                <Link href="/login" className="nav-menu-item">Staff Login</Link>
                <Link href="/register" className="nav-menu-item">Staff Registration</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
