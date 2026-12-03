import Link from "next/link";

const workspaces = [
  { href: "/demo/student-data-entry", number: "01", eyebrow: "STUDENT SUPPORT", title: "Student Data Entry", description: "Record weekly progress, classroom observations, accommodations, and goal updates.", action: "Open student data entry", tone: "purple" },
  { href: "/demo/case-manager", number: "02", eyebrow: "STUDENT SUPPORT", title: "Case Manager", description: "Review student caseloads, IEP goals, progress history, and support needs.", action: "Open case manager", tone: "sage" },
  { href: "/demo/student-scheduler", number: "03", eyebrow: "STUDENT SUPPORT", title: "Student Scheduler", description: "Look up a student's daily courses, teachers, rooms, and periods.", action: "View student schedules", tone: "blue" },
  { href: "/demo/master-schedule", number: "04", eyebrow: "SCHEDULING", title: "Master Schedule", description: "Plan sections, staffing needs, period assignments, and campus coverage.", action: "Open master schedule", tone: "purple" },
  { href: "/demo/master-grid", number: "05", eyebrow: "SCHEDULING", title: "Master Grid · With Teachers", description: "Build and review the schedule with teacher assignments and load visibility.", action: "Open teacher grid", tone: "sage" },
  { href: "/demo/master-grid-no-teachers", number: "06", eyebrow: "SCHEDULING", title: "Master Grid · No Teachers", description: "Organize course sections and period demand before assigning staff.", action: "Open course grid", tone: "blue" },
  { href: "/demo/master-staff-roster", number: "07", eyebrow: "STAFF & PLANNING", title: "Master Staff Roster", description: "Maintain staff contact details, departments, campuses, and coaching assignments.", action: "Open staff roster", tone: "purple" },
  { href: "/demo/master-roster", number: "08", eyebrow: "STAFF & PLANNING", title: "Master Roster & Class Load", description: "Review teacher loads, certifications, off periods, rooms, and scheduling constraints.", action: "Review staff loads", tone: "sage" },
  { href: "/demo/teacher-assignments", number: "09", eyebrow: "STAFF & PLANNING", title: "Teacher Course Assignment", description: "Assign specific courses and sections to teachers while tracking teaching loads.", action: "Assign courses", tone: "blue" },
  { href: "/demo/course-offering", number: "10", eyebrow: "COURSE PLANNING", title: "Course Offering", description: "Manage course catalog details, grade levels, prerequisites, credits, and schedule rules.", action: "Manage course catalog", tone: "purple" },
  { href: "/demo/class-count", number: "11", eyebrow: "COURSE PLANNING", title: "Class Count", description: "Compare requests, inclusion counts, section needs, capacity, and block differences.", action: "Review class counts", tone: "sage" },
  { href: "/demo/inclusion-support", number: "12", eyebrow: "STUDENT SUPPORT", title: "Inclusion Support", description: "Coordinate inclusion assignments and support coverage across classes and periods.", action: "Open inclusion support", tone: "blue" },
];

export default function HomePage() {
  return (
    <main className="home-page">
      <div className="home-shell">
        <section className="home-hero">
          <div className="home-kicker"><span className="home-kicker-mark">✦</span> Scheduling, support, and student progress</div>
          <h1>One connected view<br /><span>of every student.</span></h1>
          <p className="home-intro">A unified workspace for student schedules, course planning, caseload management, meetings, and progress monitoring—bringing the information your team needs into one place.</p>
          <div className="home-hero-note"><span className="home-note-dot" />Built for the people who work with students every day</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 22 }}>
            <Link href="/demo" style={{ display: "inline-flex", alignItems: "center", gap: 9, padding: "11px 16px", borderRadius: 9, background: "#715a91", color: "#fff", textDecoration: "none", fontWeight: 750, fontSize: 13, boxShadow: "0 5px 14px rgba(113,90,145,.17)" }}>Open Interactive Demo <span aria-hidden="true">→</span></Link>
            <span style={{ color: "#758078", fontSize: 11 }}>Fictional records · Editable · No district data</span>
          </div>
        </section>
        <section className="workspace-section" aria-label="Choose a workspace">
          <div className="workspace-heading">
            <div><p className="section-eyebrow">YOUR WORKSPACES</p><h2>Where would you like to start?</h2></div>
            <span className="workspace-count">12 WORKSPACES</span>
          </div>
          <div className="workspace-grid">
            {workspaces.map((workspace) => (
              <Link href={workspace.href} className={`workspace-card workspace-${workspace.tone}`} key={workspace.href}>
                <div className="workspace-card-top"><span className="workspace-number">{workspace.number}</span><span className="workspace-arrow" aria-hidden="true">↗</span></div>
                <p className="workspace-eyebrow">{workspace.eyebrow}</p>
                <h3>{workspace.title}</h3>
                <p className="workspace-description">{workspace.description}</p>
                <span className="workspace-action">{workspace.action}<span aria-hidden="true"> →</span></span>
              </Link>
            ))}
          </div>
        </section>
        <footer className="home-footer"><span>EduTrack</span><span>Progress is a team effort.</span></footer>
      </div>
    </main>
  );
}
