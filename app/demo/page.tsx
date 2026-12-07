'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import Link from 'next/link';
import { DEMO_SEED, type DemoState } from '@/lib/demo-data';

type Tab = 'overview' | 'students' | 'progress' | 'goals' | 'schedule' | 'inclusion' | 'staff' | 'admin';
const tabs: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'students', label: 'Students' },
  { id: 'progress', label: 'Progress Entry' }, { id: 'goals', label: 'IEP Goals' },
  { id: 'schedule', label: 'Scheduling' }, { id: 'inclusion', label: 'Inclusion' },
  { id: 'staff', label: 'Staff' }, { id: 'admin', label: 'Administration' },
];
const today = () => new Date().toISOString().slice(0, 10);
const newId = (prefix: string) => prefix + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
const inputStyle: CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid #d9e0dc', borderRadius: 9, background: '#fff', color: '#25312b', font: 'inherit' };
const buttonStyle: React.CSSProperties = { border: 0, borderRadius: 9, padding: '10px 14px', background: '#71569a', color: '#fff', fontWeight: 700, cursor: 'pointer' };
const softButton: React.CSSProperties = { border: '1px solid #d9e0dc', borderRadius: 9, padding: '9px 12px', background: '#fff', color: '#34413a', fontWeight: 650, cursor: 'pointer' };
const cardStyle: React.CSSProperties = { background: '#fff', border: '1px solid #e2e8e3', borderRadius: 15, padding: 20, boxShadow: '0 3px 12px rgba(30,50,40,.035)' };

export default function DemoPage() {
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<DemoState>(DEMO_SEED);
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState('');
  const [studentId, setStudentId] = useState(DEMO_SEED.students[0]?.id ?? '');
  const [studentName, setStudentName] = useState('');
  const [studentGrade, setStudentGrade] = useState('9');
  const [studentCampus, setStudentCampus] = useState('WHS');
  const [studentManager, setStudentManager] = useState('Morgan Lee');
  const [progressStudent, setProgressStudent] = useState(DEMO_SEED.students[0]?.id ?? '');
  const [progressGoal, setProgressGoal] = useState(DEMO_SEED.goals[0]?.id ?? '');
  const [progressNotes, setProgressNotes] = useState('');
  const [accommodations, setAccommodations] = useState('Extended time; visual organizer');
  const [goalArea, setGoalArea] = useState('Reading');
  const [goalDescription, setGoalDescription] = useState('');
  const [goalTarget, setGoalTarget] = useState('80% accuracy');
  const [sectionCourse, setSectionCourse] = useState('');
  const [sectionTeacher, setSectionTeacher] = useState('Morgan Lee');
  const [sectionPeriod, setSectionPeriod] = useState('2A');
  const [staffName, setStaffName] = useState('');
  const [notice, setNotice] = useState('');
  const [goalView, setGoalView] = useState<'table' | 'kanban'>('kanban');

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('elevated_demo_session_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as DemoState;
        if (parsed && Array.isArray(parsed.students) && Array.isArray(parsed.progress)) setData(parsed);
      }
    } catch { /* A damaged demo session simply starts fresh. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) sessionStorage.setItem('elevated_demo_session_v1', JSON.stringify(data));
  }, [data, ready]);

  const visibleStudents = useMemo(() => data.students.filter(s => [s.name, s.grade, s.campus, s.caseManager].join(' ').toLowerCase().includes(search.toLowerCase())), [data.students, search]);
  const studentNameFor = (id: string) => data.students.find(s => s.id === id)?.name ?? 'Unknown student';
  const goalNameFor = (id: string) => data.goals.find(g => g.id === id)?.area ?? 'Goal';

  function resetDemo() {
    setData(JSON.parse(JSON.stringify(DEMO_SEED)) as DemoState);
    setSearch(''); setNotice('Demo reset. Original sample data restored.');
    sessionStorage.removeItem('elevated_demo_session_v1');
  }
  function addStudent(e: FormEvent) {
    e.preventDefault(); if (!studentName.trim()) return;
    const s = { id: newId('S'), name: studentName.trim(), grade: studentGrade, campus: studentCampus, caseManager: studentManager, status: 'Active' };
    setData(d => ({ ...d, students: [...d.students, s] })); setStudentId(s.id); setStudentName(''); setNotice('Sample student added to this session.');
  }
  function addProgress(e: FormEvent) {
    e.preventDefault(); if (!progressNotes.trim()) return;
    setData(d => ({ ...d, progress: [{ id: newId('P'), studentId: progressStudent, date: today(), goal: progressGoal, notes: progressNotes.trim(), accommodations }, ...d.progress] }));
    setProgressNotes(''); setNotice('Progress entry saved in this demo session.');
  }
  function addGoal(e: FormEvent) {
    e.preventDefault(); if (!goalDescription.trim()) return;
    setData(d => ({ ...d, goals: [...d.goals, { id: newId('G'), studentId, area: goalArea, description: goalDescription.trim(), target: goalTarget, status: 'In progress' }] }));
    setGoalDescription(''); setNotice('IEP goal added to this demo session.');
  }
  function addSection(e: FormEvent) {
    e.preventDefault(); if (!sectionCourse.trim()) return;
    setData(d => ({ ...d, sections: [...d.sections, { id: newId('C'), course: sectionCourse.trim(), teacher: sectionTeacher, period: sectionPeriod, campus: 'WHS', room: 'TBD', type: 'General Education' }] }));
    setSectionCourse(''); setNotice('Schedule section added to this demo session.');
  }
  function addStaff(e: FormEvent) {
    e.preventDefault(); if (!staffName.trim()) return;
    setData(d => ({ ...d, staff: [...d.staff, { id: newId('T'), name: staffName.trim(), role: 'Teacher', campus: 'WHS', email: 'demo@example.edu' }] }));
    setStaffName(''); setNotice('Staff member added to this demo session.');
  }
  function setStudentStatus(id: string, status: string) {
    setData(d => ({ ...d, students: d.students.map(s => s.id === id ? { ...s, status } : s) }));
    setNotice(`Student status changed to ${status}. Historical goals and progress were retained.`);
  }
  function promoteStudent(id: string) {
    const student = data.students.find(s => s.id === id);
    if (!student) return;
    if (student.grade === '12') {
      setStudentStatus(id, 'Archived');
      setNotice(`${student.name} marked as a graduate and archived. Historical records were retained.`);
      return;
    }
    const nextGrade = String(Number(student.grade) + 1);
    setData(d => ({ ...d, students: d.students.map(s => s.id === id ? { ...s, grade: nextGrade } : s) }));
    setNotice(`${student.name} promoted to grade ${nextGrade}. Historical records were retained.`);
  }
  function cycleGoalStatus(id: string) {
    const statuses = ['In progress', 'On track', 'Needs review'];
    setData(d => ({ ...d, goals: d.goals.map(g => {
      if (g.id !== id) return g;
      return { ...g, status: statuses[(statuses.indexOf(g.status) + 1) % statuses.length] };
    }) }));
  }

  if (!ready) return <main style={{ maxWidth: 1180, margin: '40px auto', padding: 24 }}>Loading the interactive demo…</main>;

  const panel = (title: string, subtitle: string, children: ReactNode) => <section style={{ ...cardStyle, marginBottom: 18 }}><div style={{ marginBottom: 16 }}><h2 style={{ margin: 0, fontSize: 19, color: '#26342c' }}>{title}</h2><p style={{ margin: '4px 0 0', color: '#738078', fontSize: 13 }}>{subtitle}</p></div>{children}</section>;
  const table = (headers: string[], rows: ReactNode[][]) => <div style={{ overflowX: 'auto', border: '1px solid #e6ebe7', borderRadius: 10 }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}><thead><tr>{headers.map(h => <th key={h} style={{ textAlign: 'left', padding: '11px 12px', background: '#f4f6f3', color: '#68766d', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} style={{ padding: '11px 12px', borderTop: '1px solid #edf0ed', color: '#34413a', verticalAlign: 'top' }}>{cell}</td>)}</tr>)}</tbody></table></div>;

  return <main style={{ maxWidth: 1240, margin: '0 auto', padding: '28px 22px 56px', color: '#29362f' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
      <div><Link href="/" style={{ color: '#71569a', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>← Back to ElevatEd</Link><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 9 }}><h1 style={{ margin: 0, fontSize: 28, letterSpacing: '-.8px' }}>ElevatEd Demo</h1><span style={{ background: '#fff0d8', color: '#94621d', borderRadius: 20, padding: '4px 9px', fontSize: 11, fontWeight: 800 }}>SAMPLE DATA</span></div><p style={{ margin: '5px 0 0', color: '#738078', fontSize: 13 }}>Explore the workflows with fictional students and staff. No district database is connected.</p></div>
      <div style={{ display: 'flex', gap: 9, alignItems: 'center' }}><button onClick={resetDemo} style={softButton}>↻ Reset demo</button><Link href="/admin/login" style={{ ...buttonStyle, textDecoration: 'none' }}>District sign in</Link></div>
    </div>
    <div style={{ background: '#f0eaf6', border: '1px solid #e3d9ed', padding: '11px 14px', borderRadius: 11, color: '#594875', fontSize: 12, marginBottom: 18 }}><strong>Private sandbox:</strong> Changes stay in this browser tab only. Closing the tab ends the session. The original sample data returns on your next visit.</div>
    <nav aria-label="Demo workspaces" style={{ display: 'flex', gap: 7, flexWrap: 'wrap', padding: 7, background: '#e9ede9', borderRadius: 12, marginBottom: 18 }}>{tabs.map(t => <button key={t.id} onClick={() => { setTab(t.id); setNotice(''); }} style={{ ...softButton, background: tab === t.id ? '#fff' : 'transparent', borderColor: tab === t.id ? '#d8dfe0' : 'transparent', color: tab === t.id ? '#624a84' : '#637168', boxShadow: tab === t.id ? '0 1px 4px #0000000b' : 'none', padding: '8px 12px', fontSize: 12 }}>{t.label}</button>)}</nav>
    {notice && <div role="status" style={{ marginBottom: 15, background: '#eaf3eb', color: '#416b49', padding: '10px 13px', borderRadius: 9, fontSize: 13 }}>{notice}</div>}

    {tab === 'overview' && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 18 }}>{[{label:'Active students',value:data.students.filter(s=>s.status==='Active').length},{label:'IEP goals',value:data.goals.length},{label:'Progress entries',value:data.progress.length},{label:'Staff members',value:data.staff.length},{label:'Schedule sections',value:data.sections.length}].map(x=><div key={x.label} style={cardStyle}><div style={{ color:'#7b867f',fontSize:12 }}>{x.label}</div><div style={{ fontSize:29,fontWeight:800,marginTop:5 }}>{x.value}</div></div>)}</div>
      <div style={{ display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))',gap:16 }}>{panel('Recent progress','Latest sample entries',table(['Student','Date','Goal area','Notes'],data.progress.slice(0,4).map(p=>[studentNameFor(p.studentId),p.date,goalNameFor(p.goal),p.notes])))}{panel('Caseload snapshot','Students grouped by case manager',table(['Case manager','Students'],Array.from(new Set(data.students.map(s=>s.caseManager))).map(m=>[m,data.students.filter(s=>s.caseManager===m).length])))}</div>
      {panel('Explore the demo','Try the main workflows',<div style={{display:'flex',gap:10,flexWrap:'wrap'}}>{tabs.slice(1).map(t=><button key={t.id} style={softButton} onClick={()=>setTab(t.id)}>{t.label} →</button>)}</div>)}
    </>}
    {tab === 'students' && <>
      {panel('Student roster','Search, add, and remove fictional student records',<><input aria-label="Search students" placeholder="Search by name, grade, campus, or case manager…" value={search} onChange={e=>setSearch(e.target.value)} style={{...inputStyle,marginBottom:14}}/>{table(['Student','Grade','Campus','Case manager','Status','Lifecycle actions'],visibleStudents.map(s=>[<strong>{s.name}</strong>,s.grade,s.campus,s.caseManager,s.status,<div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button style={softButton} onClick={()=>setStudentStatus(s.id,s.status==='Active'?'Inactive':'Active')}>{s.status==='Active'?'Deactivate':'Reactivate'}</button><button style={softButton} onClick={()=>promoteStudent(s.id)}>{s.grade==='12'?'Graduate & archive':'Promote grade'}</button><button style={{...softButton,color:'#a34848'}} onClick={()=>setStudentStatus(s.id,'Archived')}>Archive</button></div>]))}</>)}
      {panel('Add a student','This record exists only in your current demo session',<form onSubmit={addStudent} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,alignItems:'end'}}><label>Name<input required value={studentName} onChange={e=>setStudentName(e.target.value)} style={inputStyle}/></label><label>Grade<select value={studentGrade} onChange={e=>setStudentGrade(e.target.value)} style={inputStyle}>{['6','7','8','9','10','11','12'].map(x=><option key={x}>{x}</option>)}</select></label><label>Campus<select value={studentCampus} onChange={e=>setStudentCampus(e.target.value)} style={inputStyle}>{['WHS','NGC','Hall','Tison'].map(x=><option key={x}>{x}</option>)}</select></label><label>Case manager<select value={studentManager} onChange={e=>setStudentManager(e.target.value)} style={inputStyle}>{data.staff.filter(s=>s.role==='Case Manager'||s.role==='Inclusion Specialist').map(s=><option key={s.id}>{s.name}</option>)}</select></label><button style={buttonStyle}>Add student</button></form>)}
    </>}
    {tab === 'progress' && <>
      {panel('Weekly progress entry','Record an observation and accommodations used',<form onSubmit={addProgress} style={{display:'grid',gap:12}}><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:10}}><label>Student<select value={progressStudent} onChange={e=>{setProgressStudent(e.target.value);setProgressGoal(data.goals.find(g=>g.studentId===e.target.value)?.id??'')}} style={inputStyle}>{data.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>IEP goal<select value={progressGoal} onChange={e=>setProgressGoal(e.target.value)} style={inputStyle}>{data.goals.filter(g=>g.studentId===progressStudent).map(g=><option key={g.id} value={g.id}>{g.area} — {g.target}</option>)}</select></label></div><label>Progress notes<textarea required rows={3} value={progressNotes} onChange={e=>setProgressNotes(e.target.value)} placeholder="Describe the skill, level of support, and observed performance…" style={inputStyle}/></label><label>Accommodations used<input value={accommodations} onChange={e=>setAccommodations(e.target.value)} style={inputStyle}/></label><div><button style={buttonStyle} disabled={!data.students.length||!progressGoal}>Save progress entry</button></div></form>)}
      {panel('Progress history','Entries created in this session',table(['Student','Date','Goal','Progress notes','Accommodations','Action'],data.progress.map(p=>[studentNameFor(p.studentId),p.date,goalNameFor(p.goal),p.notes,p.accommodations,<button style={{...softButton,color:'#a34848'}} onClick={()=>setData(d=>({...d,progress:d.progress.filter(x=>x.id!==p.id)}))}>Delete</button>])))}
    </>}
    {tab === 'goals' && <>
      {panel('IEP goal bank','Track goal status in a table or move goals through the Kanban workflow',<><div style={{display:'flex',gap:8,marginBottom:14}}><button style={goalView==='kanban'?buttonStyle:softButton} onClick={()=>setGoalView('kanban')}>Kanban board</button><button style={goalView==='table'?buttonStyle:softButton} onClick={()=>setGoalView('table')}>Table view</button></div>{goalView==='table'?table(['Student','Area','Goal','Target','Status','Action'],data.goals.map(g=>[studentNameFor(g.studentId),g.area,g.description,g.target,g.status,<button style={softButton} onClick={()=>cycleGoalStatus(g.id)}>Move status</button>])):<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>{['In progress','On track','Needs review'].map(status=><div key={status} style={{background:'#f4f6f3',border:'1px solid #e2e8e3',borderRadius:12,padding:12,minHeight:180}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}><strong>{status}</strong><span style={{fontSize:12,color:'#738078'}}>{data.goals.filter(g=>g.status===status).length}</span></div>{data.goals.filter(g=>g.status===status).map(g=><div key={g.id} style={{background:'#fff',border:'1px solid #e2e8e3',borderRadius:9,padding:11,marginBottom:8}}><strong style={{fontSize:13}}>{g.area} · {studentNameFor(g.studentId)}</strong><p style={{fontSize:12,color:'#68766d',lineHeight:1.5,margin:'6px 0'}}>{g.description}</p><div style={{fontSize:11,color:'#879188',marginBottom:8}}>Target: {g.target}</div><button style={softButton} onClick={()=>cycleGoalStatus(g.id)}>Move to next status →</button></div>)}</div>)}</div>}</>)}
      {panel('Add an IEP goal','Attach a fictional goal to a student',<form onSubmit={addGoal} style={{display:'grid',gap:10}}><label>Student<select value={studentId} onChange={e=>setStudentId(e.target.value)} style={inputStyle}>{data.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}><label>Goal area<input value={goalArea} onChange={e=>setGoalArea(e.target.value)} style={inputStyle}/></label><label>Target<input value={goalTarget} onChange={e=>setGoalTarget(e.target.value)} style={inputStyle}/></label></div><label>Goal description<textarea required rows={2} value={goalDescription} onChange={e=>setGoalDescription(e.target.value)} style={inputStyle}/></label><button style={buttonStyle}>Add goal</button></form>)}
    </>}
    {tab === 'schedule' && <>
      {panel('Master schedule','Sample sections across high school and middle school campuses',table(['Course / role','Teacher','Period','Campus','Room','Type'],data.sections.map(s=>[s.course,s.teacher,s.period,s.campus,s.room,s.type])))}
      {panel('Add a schedule section','Try creating a course or period assignment',<form onSubmit={addSection} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:10,alignItems:'end'}}><label>Course<input required value={sectionCourse} onChange={e=>setSectionCourse(e.target.value)} style={inputStyle}/></label><label>Teacher<select value={sectionTeacher} onChange={e=>setSectionTeacher(e.target.value)} style={inputStyle}>{data.staff.map(s=><option key={s.id}>{s.name}</option>)}</select></label><label>Period<select value={sectionPeriod} onChange={e=>setSectionPeriod(e.target.value)} style={inputStyle}>{['1','2A','3B','4A','5B','6A','7B','8'].map(p=><option key={p}>{p}</option>)}</select></label><button style={buttonStyle}>Add section</button></form>)}
    </>}
    {tab === 'inclusion' && <>
      {panel('Inclusion support coverage','Sample inclusion assignments are linked to the master schedule',table(['Course','Period','Campus','General education teacher','Inclusion staff','Coverage'],data.sections.filter(s=>s.type==='Inclusion'||s.course==='English I'||s.course==='Algebra I').map(s=>[s.course,s.period,s.campus,s.course==='English I'?'Morgan Lee':s.course==='Algebra I'?'Taylor Brooks':'Taylor Brooks','Jamie Patel',<span style={{color:'#4f7b57',fontWeight:700}}>Assigned</span>])))}
      {panel('Support planning notes','Use this workspace to review coverage and identify gaps',<ul style={{margin:0,paddingLeft:20,color:'#536158',fontSize:14,lineHeight:2}}><li>Inclusion support is teaching time and belongs on the master schedule.</li><li>Conference, PLC, and off-period blocks should remain distinct from instructional assignments.</li><li>Check campus, period, and staff availability before confirming coverage.</li></ul>)}
    </>}
    {tab === 'staff' && <>
      {panel('Staff directory','Sample staff and case manager assignments',table(['Name','Role','Campus','Email'],data.staff.map(s=>[s.name,s.role,s.campus,s.email])))}
      {panel('Add staff member','Add a fictional staff profile for this session',<form onSubmit={addStaff} style={{display:'flex',gap:10,flexWrap:'wrap'}}><input required value={staffName} onChange={e=>setStaffName(e.target.value)} placeholder="Staff member name" style={{...inputStyle,maxWidth:360}}/><button style={buttonStyle}>Add staff</button></form>)}
    </>}
    {tab === 'admin' && <>
      {panel('District administration','A preview of administrative controls',<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>{[['District profile','Demo Unified School District','Active'],['Campuses','WHS · NGC · Hall · Tison','4 campuses'],['School year','2026–2027','Current'],['Modules','Student Support · Scheduling · Inclusion','Demo enabled'],['Data management','Browser-only sample records','No database'],['User access','Sample role directory','Demo only']].map(x=><div key={x[0]} style={{border:'1px solid #e6ebe7',borderRadius:11,padding:14}}><div style={{fontSize:12,color:'#758178'}}>{x[0]}</div><strong style={{display:'block',margin:'5px 0'}}>{x[1]}</strong><span style={{fontSize:12,color:'#56805e'}}>{x[2]}</span></div>)}</div>)}
      {panel('Demo data controls','All edits are temporary and isolated from district records',<div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}><button onClick={resetDemo} style={buttonStyle}>Restore original sample data</button><span style={{fontSize:12,color:'#758178'}}>No Supabase writes. No real student information.</span></div>)}
    </>}
    <footer style={{marginTop:26,paddingTop:18,borderTop:'1px solid #e1e7e2',display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',color:'#849087',fontSize:12}}><span>ElevatEd · Interactive product demo</span><span>All names and records are fictional.</span></footer>
  </main>;
}
