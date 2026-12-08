import Link from "next/link";

const workspaces = [
  { href: "/teacher", number: "01", eyebrow: "STUDENT SUPPORT", title: "Student Data Entry", description: "Record weekly progress, classroom observations, accommodations, and goal updates.", action: "Open student data entry", tone: "purple" },
  { href: "/case-manager", number: "02", eyebrow: "STUDENT SUPPORT", title: "Case Manager", description: "Review student caseloads, IEP goals, progress history, and support needs.", action: "Open case manager", tone: "sage" },
  { href: "/student-scheduler", number: "03", eyebrow: "SCHEDULING", title: "Student Scheduler", description: "Look up a student's daily courses, teachers, rooms, and periods.", action: "View student schedules", tone: "blue" },
  { href: "/course-requests", number: "04", eyebrow: "COURSE PLANNING", title: "Student Course Requests", description: "Open selection windows, review student requests, and calculate course demand.", action: "Review course requests", tone: "purple" },
  { href: "/master-schedule", number: "05", eyebrow: "SCHEDULING", title: "Master Schedule", description: "Plan sections, staffing needs, period assignments, and campus coverage.", action: "Open master schedule", tone: "purple" },
  { href: "/master-grid", number: "06", eyebrow: "SCHEDULING", title: "Master Schedule Grid · View / Edit", description: "Inspect the saved master schedule or edit it in a spreadsheet-style drag-and-drop grid.", action: "Open teacher grid", tone: "sage" },
  { href: "/master-staff-roster", number: "07", eyebrow: "STAFF & PLANNING", title: "Master Staff Roster", description: "Maintain staff contact details, departments, campuses, and coaching assignments.", action: "Open staff roster", tone: "purple" },
  { href: "/master-roster", number: "08", eyebrow: "STAFF & PLANNING", title: "Master Roster & Class Load", description: "Review teacher loads, certifications, off periods, rooms, and scheduling constraints.", action: "Review staff loads", tone: "sage" },
  { href: "/teacher-assignments", number: "09", eyebrow: "STAFF & PLANNING", title: "Teacher Course Assignment", description: "Assign specific courses and sections to teachers while tracking teaching loads.", action: "Assign courses", tone: "blue" },
  { href: "/course-offering", number: "10", eyebrow: "COURSE PLANNING", title: "Course Offering", description: "Manage course catalog details, grade levels, prerequisites, credits, and schedule rules.", action: "Manage course catalog", tone: "purple" },
  { href: "/class-count", number: "11", eyebrow: "COURSE PLANNING", title: "Class Count", description: "Compare requests, inclusion counts, section needs, capacity, and block differences.", action: "Review class counts", tone: "sage" },
  { href: "/inclusion-support", number: "12", eyebrow: "STUDENT SUPPORT", title: "Inclusion Support", description: "Coordinate inclusion assignments and support coverage across classes and periods.", action: "Open inclusion support", tone: "blue" },
];

export default function WorkspacePage() {
  return (
    <main className="home-page workspace-home">
      <div className="home-shell">
        <section className="home-hero">
          <div className="home-kicker"><span className="home-kicker-mark">✦</span> ELEVATED WORKSPACE</div>
          <h1>Your work,<br /><span>connected.</span></h1>
          <p className="home-intro">Choose a workspace to manage student support, schedules, staff assignments, and course planning.</p>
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
        <footer className="home-footer"><span>ElevatEd</span><span>Everything connected. Every student moving forward.</span></footer>
      </div>
    </main>
  );
}
