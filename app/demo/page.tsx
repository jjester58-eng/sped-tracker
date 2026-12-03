"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import styles from "./demo.module.css";

type Campus = "WHS" | "NGC";
type Tab = "students" | "staff" | "classes";

type DemoStudent = {
  id: string;
  name: string;
  grade: string;
  campus: Campus;
  caseManager: string;
  status: "On track" | "Review needed";
  accommodations?: string[];
  iepFocus?: string;
  latestProgress?: string;
};

type DemoStaff = {
  id: string;
  name: string;
  role: string;
  department: string;
  email: string;
  campus: Campus;
};

type DemoClass = {
  id: string;
  course: string;
  teacher: string;
  period: string;
  room: string;
  campus: Campus;
  capacity: string;
};

type DemoData = {
  students: DemoStudent[];
  staff: DemoStaff[];
  classes: DemoClass[];
};

type FormValues = {
  name: string;
  grade: string;
  campus: Campus;
  caseManager: string;
  status: "On track" | "Review needed";
  role: string;
  department: string;
  email: string;
  course: string;
  teacher: string;
  period: string;
  room: string;
  capacity: string;
};

const STORAGE_KEY = "elevated-admin-sales-demo-v2";

const seedData: DemoData = {
  students: [
    { id: "stu-101", name: "Avery Bennett", grade: "10", campus: "WHS", caseManager: "Dana Mitchell", status: "On track" },
    { id: "stu-102", name: "Jordan Ellis", grade: "11", campus: "WHS", caseManager: "Morgan Lee", status: "Review needed", accommodations: ["Extra time (1.5x)", "Small-group testing"], iepFocus: "Reading comprehension", latestProgress: "Completed 4 of 5 reading responses with text evidence." },
    { id: "stu-103", name: "Morgan Price", grade: "12", campus: "WHS", caseManager: "Dana Mitchell", status: "On track" },
    { id: "stu-104", name: "Riley Carter", grade: "10", campus: "WHS", caseManager: "Morgan Lee", status: "On track", accommodations: ["Extended time for assignments"], iepFocus: "Math problem-solving", latestProgress: "Solved 8 of 10 multi-step problems independently." },
    { id: "stu-201", name: "Taylor Brooks", grade: "9", campus: "NGC", caseManager: "Elena Vasquez", status: "On track" },
    { id: "stu-202", name: "Cameron Reed", grade: "9", campus: "NGC", caseManager: "Elena Vasquez", status: "Review needed", accommodations: ["Extra time (1.5x)", "Preferential seating"], iepFocus: "Written expression", latestProgress: "Produced a 5-sentence paragraph using a planning organizer." },
    { id: "stu-203", name: "Quinn Foster", grade: "9", campus: "NGC", caseManager: "Daniel Carter", status: "On track" },
    { id: "stu-204", name: "Hayden Flores", grade: "9", campus: "NGC", caseManager: "Daniel Carter", status: "On track", accommodations: ["Checks for understanding"], iepFocus: "Reading fluency", latestProgress: "Read the passage at 112 correct words per minute." },
  ],
  staff: [
    { id: "staff-101", name: "Dana Mitchell", role: "Case Manager", department: "Special Education", email: "dmitchell@example.edu", campus: "WHS" },
    { id: "staff-102", name: "Morgan Lee", role: "Case Manager", department: "Special Education", email: "mlee@example.edu", campus: "WHS" },
    { id: "staff-103", name: "Elena Vasquez", role: "Special Education Teacher", department: "Student Support", email: "evasquez@example.edu", campus: "NGC" },
    { id: "staff-104", name: "Daniel Carter", role: "Special Education Teacher", department: "Student Support", email: "dcarter@example.edu", campus: "NGC" },
    { id: "staff-105", name: "Harper Nguyen", role: "Inclusion Teacher", department: "Science", email: "hnguyen@example.edu", campus: "WHS" },
    { id: "staff-106", name: "Jamie Patel", role: "Paraprofessional", department: "Student Support", email: "jpatel@example.edu", campus: "NGC" },
  ],
  classes: [
    { id: "class-101", course: "English II", teacher: "Dana Mitchell", period: "2", room: "B214", campus: "WHS", capacity: "24" },
    { id: "class-102", course: "Algebra II", teacher: "Harper Nguyen", period: "3", room: "C108", campus: "WHS", capacity: "26" },
    { id: "class-103", course: "Biology", teacher: "Harper Nguyen", period: "4", room: "D302", campus: "WHS", capacity: "24" },
    { id: "class-104", course: "U.S. History", teacher: "Morgan Lee", period: "5", room: "A116", campus: "WHS", capacity: "25" },
    { id: "class-105", course: "English III", teacher: "Dana Mitchell", period: "1", room: "B210", campus: "WHS", capacity: "24" },
    { id: "class-106", course: "Geometry", teacher: "Harper Nguyen", period: "6", room: "C110", campus: "WHS", capacity: "26" },
    { id: "class-107", course: "Chemistry", teacher: "Harper Nguyen", period: "7", room: "D305", campus: "WHS", capacity: "22" },
    { id: "class-108", course: "World History", teacher: "Morgan Lee", period: "8", room: "A118", campus: "WHS", capacity: "25" },
    { id: "class-201", course: "English I", teacher: "Elena Vasquez", period: "1", room: "N112", campus: "NGC", capacity: "22" },
    { id: "class-202", course: "Algebra I", teacher: "Daniel Carter", period: "2", room: "N205", campus: "NGC", capacity: "24" },
    { id: "class-203", course: "Biology", teacher: "Daniel Carter", period: "3", room: "N308", campus: "NGC", capacity: "22" },
    { id: "class-204", course: "World Geography", teacher: "Elena Vasquez", period: "4", room: "N120", campus: "NGC", capacity: "24" },
    { id: "class-205", course: "English I", teacher: "Elena Vasquez", period: "5", room: "N114", campus: "NGC", capacity: "22" },
    { id: "class-206", course: "Geometry", teacher: "Daniel Carter", period: "6", room: "N207", campus: "NGC", capacity: "24" },
    { id: "class-207", course: "Chemistry", teacher: "Daniel Carter", period: "7", room: "N310", campus: "NGC", capacity: "22" },
    { id: "class-208", course: "U.S. History", teacher: "Elena Vasquez", period: "8", room: "N122", campus: "NGC", capacity: "24" },
  ],
};

const blankForm = (tab: Tab): FormValues => ({
  name: "",
  grade: tab === "students" ? ("" as string) : "",
  campus: "WHS",
  caseManager: "",
  status: "On track",
  role: "",
  department: "",
  email: "",
  course: "",
  teacher: "",
  period: "",
  room: "",
  capacity: "24",
});

export default function DemoWorkspacePage() {
  const [data, setData] = useState<DemoData>(seedData);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("students");
  const [caseManagerFilter, setCaseManagerFilter] = useState("Dana Mitchell");
  const [campusFilter, setCampusFilter] = useState<"All" | Campus>("All");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormValues>(blankForm("students"));

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as DemoData;
        if (parsed.students && parsed.staff && parsed.classes) setData(parsed);
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data, ready]);

  const visibleStudents = useMemo(() => data.students.filter((item) => {
    const matchesCampus = campusFilter === "All" || item.campus === campusFilter;
    const term = search.toLowerCase().trim();
    return matchesCampus && (!term || [item.name, item.grade, item.caseManager, item.status].some((value) => value.toLowerCase().includes(term)));
  }), [data.students, campusFilter, search]);

  const visibleStaff = useMemo(() => data.staff.filter((item) => {
    const matchesCampus = campusFilter === "All" || item.campus === campusFilter;
    const term = search.toLowerCase().trim();
    return matchesCampus && (!term || [item.name, item.role, item.department, item.email].some((value) => value.toLowerCase().includes(term)));
  }), [data.staff, campusFilter, search]);

  const visibleClasses = useMemo(() => data.classes.filter((item) => {
    const matchesCampus = campusFilter === "All" || item.campus === campusFilter;
    const term = search.toLowerCase().trim();
    return matchesCampus && (!term || [item.course, item.teacher, item.period, item.room].some((value) => value.toLowerCase().includes(term)));
  }), [data.classes, campusFilter, search]);

  const openAdd = () => {
    setEditingId(null);
    setForm(blankForm(tab));
    setFormOpen(true);
  };

  const openEditStudent = (item: DemoStudent) => {
    setEditingId(item.id);
    setForm({ ...blankForm("students"), name: item.name, grade: item.grade, campus: item.campus, caseManager: item.caseManager, status: item.status });
    setFormOpen(true);
  };

  const openEditStaff = (item: DemoStaff) => {
    setEditingId(item.id);
    setForm({ ...blankForm("staff"), name: item.name, role: item.role, department: item.department, email: item.email, campus: item.campus });
    setFormOpen(true);
  };

  const openEditClass = (item: DemoClass) => {
    setEditingId(item.id);
    setForm({ ...blankForm("classes"), course: item.course, teacher: item.teacher, period: item.period, room: item.room, capacity: item.capacity, campus: item.campus });
    setFormOpen(true);
  };

  const saveRecord = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = editingId || `${tab}-${Date.now()}`;

    if (tab === "students") {
      const record: DemoStudent = { id, name: form.name.trim(), grade: form.grade, campus: form.campus, caseManager: form.caseManager.trim(), status: form.status };
      setData((current) => ({ ...current, students: editingId ? current.students.map((item) => item.id === id ? record : item) : [...current.students, record] }));
    } else if (tab === "staff") {
      const record: DemoStaff = { id, name: form.name.trim(), role: form.role.trim(), department: form.department.trim(), email: form.email.trim(), campus: form.campus };
      setData((current) => ({ ...current, staff: editingId ? current.staff.map((item) => item.id === id ? record : item) : [...current.staff, record] }));
    } else {
      const record: DemoClass = { id, course: form.course.trim(), teacher: form.teacher.trim(), period: form.period.trim(), room: form.room.trim(), campus: form.campus, capacity: form.capacity };
      setData((current) => ({ ...current, classes: editingId ? current.classes.map((item) => item.id === id ? record : item) : [...current.classes, record] }));
    }

    setFormOpen(false);
    setEditingId(null);
  };

  const removeRecord = (id: string) => {
    if (!window.confirm("Remove this fictional demo record?")) return;
    setData((current) => ({
      students: current.students.filter((item) => item.id !== id),
      staff: current.staff.filter((item) => item.id !== id),
      classes: current.classes.filter((item) => item.id !== id),
    }));
  };

  const resetDemo = () => {
    setData(JSON.parse(JSON.stringify(seedData)) as DemoData);
    setCampusFilter("All");
    setSearch("");
    setTab("students");
    setFormOpen(false);
  };

  const countForCampus = (campus: Campus) => ({
    students: data.students.filter((item) => item.campus === campus).length,
    staff: data.staff.filter((item) => item.campus === campus).length,
    classes: data.classes.filter((item) => item.campus === campus).length,
  });

  const currentCount = tab === "students" ? visibleStudents.length : tab === "staff" ? visibleStaff.length : visibleClasses.length;
  const campusLabel = campusFilter === "All" ? "Both pilot campuses" : campusFilter === "WHS" ? "Weatherford High School" : "Ninth Grade Center";

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div>
            <div className={styles.eyebrow}><span>✦</span> ELEVATED · INTERACTIVE DEMO</div>
            <h1>One workspace.<br /><span>A connected workspace.</span></h1>
            <p>Explore fictional student, staff, and class records for the initial two-campus pilot.</p>
          </div>
          <div className={styles.headerActions}>
            <span className={styles.demoTag}>INTERACTIVE DEMO</span>
            <button className={styles.secondaryButton} type="button" onClick={resetDemo}>↺ Restore sample data</button>
          </div>
        </header>

        <div className={styles.privacyNote}>
          <span>ⓘ</span>
          <div><strong>Fictional demonstration records only.</strong> Changes save in this browser for the presentation and are never sent to the district database.</div>
        </div>

        <section className={styles.campusGrid} aria-label="Pilot campuses">
          {(["WHS", "NGC"] as Campus[]).map((campus) => {
            const counts = countForCampus(campus);
            return (
              <button key={campus} type="button" className={`${styles.campusCard} ${campusFilter === campus ? styles.campusSelected : ""}`} onClick={() => setCampusFilter(campusFilter === campus ? "All" : campus)}>
                <span className={styles.campusCode}>{campus}</span>
                <span className={styles.campusName}>{campus === "WHS" ? "Weatherford High School" : "Ninth Grade Center"}</span>
                <span className={styles.campusGrade}>{campus === "WHS" ? "Grades 10–12" : "Grade 9"}</span>
                <span className={styles.campusCounts}>{counts.students} students · {counts.staff} staff · {counts.classes} classes</span>
              </button>
            );
          })}
        </section>

        <section className={styles.metrics} aria-label="Demo totals">
          <div className={styles.metric}><span>STUDENTS</span><strong>{data.students.length}</strong><small>Across both campuses</small></div>
          <div className={styles.metric}><span>STAFF</span><strong>{data.staff.length}</strong><small>Teachers and support staff</small></div>
          <div className={styles.metric}><span>CLASSES</span><strong>{data.classes.length}</strong><small>Math, science, ELA, history</small></div>
          <div className={styles.metric}><span>PILOT CAMPUSES</span><strong>2</strong><small>WHS + NGC</small></div>
        </section>

        <section className={styles.workspace}>
          <div className={styles.workspaceHeading}>
            <div><div className={styles.sectionEyebrow}>EDITABLE SAMPLE DATA</div><h2>Explore the records</h2><p>{campusLabel} · {currentCount} {tab === "students" ? "students" : tab === "staff" ? "staff records" : "class sections"}</p></div>
            <button className={styles.primaryButton} type="button" onClick={openAdd}>＋ Add {tab === "students" ? "student" : tab === "staff" ? "staff member" : "class"}</button>
          </div>

          <div className={styles.toolbar}>
            <div className={styles.tabs} role="tablist" aria-label="Record type">
              <button type="button" role="tab" aria-selected={tab === "students"} className={tab === "students" ? styles.activeTab : ""} onClick={() => { setTab("students"); setSearch(""); }}>Students <span>{data.students.length}</span></button>
              <button type="button" role="tab" aria-selected={tab === "staff"} className={tab === "staff" ? styles.activeTab : ""} onClick={() => { setTab("staff"); setSearch(""); }}>Staff <span>{data.staff.length}</span></button>
              <button type="button" role="tab" aria-selected={tab === "classes"} className={tab === "classes" ? styles.activeTab : ""} onClick={() => { setTab("classes"); setSearch(""); }}>Classes <span>{data.classes.length}</span></button>
            </div>
            <div className={styles.filters}>
              <select aria-label="Filter by campus" value={campusFilter} onChange={(event) => setCampusFilter(event.target.value as "All" | Campus)}>
                <option value="All">All pilot campuses</option><option value="WHS">WHS</option><option value="NGC">NGC</option>
              </select>
              <input aria-label="Search records" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${tab}…`} />
            </div>
          </div>

          {!ready ? <div className={styles.loading}>Loading demonstration records…</div> : (
            <div className={styles.tableWrap}>
              {tab === "students" && <table><thead><tr><th>Student</th><th>Grade</th><th>Campus</th><th>Case manager</th><th>Status</th><th /></tr></thead><tbody>
                {visibleStudents.map((item) => <tr key={item.id}><td><strong>{item.name}</strong><small>Demo ID · {item.id.toUpperCase()}</small></td><td>{item.grade}</td><td><span className={styles.campusPill}>{item.campus}</span></td><td>{item.caseManager || "—"}</td><td><span className={item.status === "On track" ? styles.statusGood : styles.statusReview}>{item.status}</span></td><td className={styles.rowActions}><button type="button" onClick={() => openEditStudent(item)}>Edit</button><button type="button" onClick={() => removeRecord(item.id)}>Delete</button></td></tr>)}
              </tbody></table>}
              {tab === "staff" && <table><thead><tr><th>Staff member</th><th>Role</th><th>Department</th><th>Campus</th><th>Email</th><th /></tr></thead><tbody>
                {visibleStaff.map((item) => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{item.role}</td><td>{item.department}</td><td><span className={styles.campusPill}>{item.campus}</span></td><td>{item.email}</td><td className={styles.rowActions}><button type="button" onClick={() => openEditStaff(item)}>Edit</button><button type="button" onClick={() => removeRecord(item.id)}>Delete</button></td></tr>)}
              </tbody></table>}
              {tab === "classes" && <table><thead><tr><th>Course / section</th><th>Teacher</th><th>Period</th><th>Room</th><th>Campus</th><th>Capacity</th><th /></tr></thead><tbody>
                {visibleClasses.map((item) => <tr key={item.id}><td><strong>{item.course}</strong><small>Section · {item.id.toUpperCase()}</small></td><td>{item.teacher}</td><td>{item.period}</td><td>{item.room}</td><td><span className={styles.campusPill}>{item.campus}</span></td><td>{item.capacity}</td><td className={styles.rowActions}><button type="button" onClick={() => openEditClass(item)}>Edit</button><button type="button" onClick={() => removeRecord(item.id)}>Delete</button></td></tr>)}
              </tbody></table>}
              {currentCount === 0 && <div className={styles.empty}>No matching records. Change the campus filter or add a record.</div>}
            </div>
          )}
        </section>


        <section className={styles.workspace} style={{ marginTop: 24 }}>
          <div className={styles.workspaceHeading}>
            <div><div className={styles.sectionEyebrow}>CASE MANAGER WORKSPACE</div><h2>Caseload snapshot</h2><p>What a case manager sees when opening their assigned students</p></div>
          </div>
          <div className={styles.toolbar}>
            <div className={styles.tabs}><span className={styles.activeTab} style={{ padding: "10px 14px" }}>Assigned student caseload</span></div>
            <div className={styles.filters}>
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>Case manager
                <select value={caseManagerFilter} onChange={(event) => setCaseManagerFilter(event.target.value)}>
                  {["All case managers", ...Array.from(new Set(data.students.map((student) => student.caseManager)))].map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className={styles.tableWrap}>
            <table><thead><tr><th>Student / Grade</th><th>Case manager</th><th>IEP focus</th><th>Accommodations</th><th>Latest progress note</th><th>Status</th></tr></thead><tbody>
              {data.students.filter((student) => caseManagerFilter === "All case managers" || student.caseManager === caseManagerFilter).map((student) => <tr key={student.id}>
                <td><strong>{student.name}</strong><small>Grade {student.grade} · {student.campus}</small></td>
                <td>{student.caseManager}</td>
                <td>{student.iepFocus || "IEP goals not entered"}</td>
                <td>{student.accommodations?.length ? student.accommodations.map((item) => <span key={item} className={styles.campusPill} style={{ display: "inline-block", margin: "2px 4px 2px 0" }}>{item}</span>) : "No listed accommodations"}</td>
                <td>{student.latestProgress || "No progress entry yet"}</td>
                <td><span className={student.status === "On track" ? styles.statusGood : styles.statusReview}>{student.status}</span></td>
              </tr>)}
            </tbody></table>
          </div>
          <p style={{ color: "#64748b", fontSize: 13, margin: "14px 0 0" }}>Demo view only: each case manager's roster is represented by the assigned-to field. Select a case manager to see only that person’s assigned students. The two Extra Time examples are highlighted in the accommodations column.</p>
        </section>
\n
        <section className={styles.workspace} style={{ marginTop: 24 }}>
          <div className={styles.workspaceHeading}>
            <div><div className={styles.sectionEyebrow}>DEMO MODULES</div><h2>Explore every workspace</h2><p>Each module opens with fictional sample records instead of connecting to Supabase.</p></div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
            {[
              ["Student Data Entry","/demo/student-data-entry","Weekly observations and progress notes"],
              ["Case Manager","/demo/case-manager","Caseloads, IEP goals, accommodations"],
              ["Student Scheduler","/demo/student-scheduler","Student schedule lookup"],
              ["Master Schedule","/demo/master-schedule","Course demand and section planning"],
              ["Master Grid · With Teachers","/demo/master-grid","Teacher and period assignments"],
              ["Master Grid · No Teachers","/demo/master-grid-no-teachers","Course grid planning"],
              ["Master Staff Roster","/demo/master-staff-roster","Staff and campus directory"],
              ["Master Roster & Class Load","/demo/master-roster","Teaching loads and constraints"],
              ["Teacher Course Assignment","/demo/teacher-assignments","Teacher-to-section assignments"],
              ["Course Offering","/demo/course-offering","Core course catalog"],
              ["Class Count","/demo/class-count","Requests, capacity, inclusion counts"],
              ["Inclusion Support","/demo/inclusion-support","Support assignments by class"],
              ["School Administration","/demo/admin","Campus and module settings"],
            ].map(([title,href,description]) => <a key={href} href={href} style={{display:"block",padding:16,border:"1px solid #e2e8f0",borderRadius:12,textDecoration:"none",color:"#172033",background:"#fff"}}>
              <strong style={{display:"block",marginBottom:6}}>{title}</strong><span style={{fontSize:13,color:"#64748b"}}>{description}</span><span style={{display:"block",fontSize:12,fontWeight:700,color:"#526a91",marginTop:12}}>Open sample workspace →</span>
            </a>)}
          </div>
        </section>
\n        <footer className={styles.footer}><span>ElevatEd · Interactive Demo</span><span>WHS + NGC first · Junior highs can be added in a later phase</span></footer>
      </div>

      {formOpen && <div className={styles.modalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false); }}>
        <form className={styles.modal} onSubmit={saveRecord} aria-label={`${editingId ? "Edit" : "Add"} ${tab}`}>
          <div className={styles.modalHeading}><div><span>{editingId ? "EDIT RECORD" : "NEW RECORD"}</span><h2>{editingId ? "Update" : "Add"} {tab === "students" ? "student" : tab === "staff" ? "staff member" : "class section"}</h2></div><button type="button" aria-label="Close" onClick={() => setFormOpen(false)}>×</button></div>
          <div className={styles.formGrid}>
            {tab === "students" && <>
              <label>Student name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="First and last name" /></label>
              <label>Grade<select required value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}><option value="">Choose grade</option>{["9", "10", "11", "12"].map((grade) => <option key={grade} value={grade}>{grade}</option>)}</select></label>
              <label>Campus<select value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value as Campus })}><option value="WHS">WHS</option><option value="NGC">NGC</option></select></label>
              <label>Case manager<input value={form.caseManager} onChange={(e) => setForm({ ...form, caseManager: e.target.value })} placeholder="Staff member name" /></label>
              <label>Status<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as FormValues["status"] })}><option>On track</option><option>Review needed</option></select></label>
            </>}
            {tab === "staff" && <>
              <label>Staff name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="First and last name" /></label>
              <label>Role<input required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="Teacher, case manager…" /></label>
              <label>Department<input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="Department" /></label>
              <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.edu" /></label>
              <label>Campus<select value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value as Campus })}><option value="WHS">WHS</option><option value="NGC">NGC</option></select></label>
            </>}
            {tab === "classes" && <>
              <label>Course name<input required value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} placeholder="Course / section" /></label>
              <label>Teacher<input required value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })} placeholder="Assigned teacher" /></label>
              <label>Period<input required value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} placeholder="1, 2, A1…" /></label>
              <label>Room<input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder="Room" /></label>
              <label>Capacity<input type="number" min="1" max="60" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label>
              <label>Campus<select value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value as Campus })}><option value="WHS">WHS</option><option value="NGC">NGC</option></select></label>
            </>}
          </div>
          <div className={styles.modalActions}><button type="button" className={styles.secondaryButton} onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className={styles.primaryButton}>{editingId ? "Save changes" : "Add record"}</button></div>
        </form>
      </div>}
    </main>
  );
}
