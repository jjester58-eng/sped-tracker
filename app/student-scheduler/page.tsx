"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSupabase } from "@/lib/useSupabase";
import styles from "./student.module.css";

type School = { id: string; name: string; master_schedule_published: boolean };
type Student = { id: string; school_id: string; name: string; grade_level: string | null; status: string | null; is_active: boolean; local_student_id: string | null };
type Membership = { school_id: string | null; role: string; enabled_modules: string[] | null };
type Period = { id: string; name: string; sort_order: number | null; start_time: string | null; end_time: string | null };
type Teacher = { id: string; name: string | null };
type ScheduleEntry = { id: string; course_name: string | null; room: string | null; class_period_id: string; teacher_id: string | null; school_year: string };

const years = ["2026-27", "2027-28", "2028-29"];

function formatTime(value: string | null) {
  if (!value) return "Time not set";
  const [hourText, minute] = value.split(":");
  const hour = Number(hourText);
  if (!Number.isFinite(hour)) return value;
  return `${hour % 12 || 12}:${minute?.slice(0, 2) || "00"} ${hour >= 12 ? "PM" : "AM"}`;
}

export default function StudentScheduleLookupPage() {
  const db = useSupabase() as any;
  const [userEmail, setUserEmail] = useState("");
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [year, setYear] = useState("2026-27");
  const [periods, setPeriods] = useState<Period[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [schedule, setSchedule] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [published, setPublished] = useState(false);

  const selectedStudent = students.find((student) => student.id === studentId) || null;
  const selectedSchool = schools.find((school) => school.id === schoolId) || null;

  const loadAccess = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: authData, error: authError } = await db.auth.getUser();
    if (authError || !authData?.user) {
      setSignedIn(false);
      setLoading(false);
      return;
    }
    setSignedIn(true);
    setUserEmail(authData.user.email || "");

    const [{ data: memberships, error: membershipError }, { data: isAdmin }] = await Promise.all([
      db.from("user_memberships").select("school_id,role,enabled_modules").eq("user_id", authData.user.id).eq("is_active", true),
      db.rpc("is_admin"),
    ]);
    if (membershipError) {
      setError("Unable to verify your school access. Please contact an ElevatEd administrator.");
      setLoading(false);
      return;
    }

    let schoolQuery = db.from("schools").select("id,name,master_schedule_published").eq("is_active", true).order("name");
    if (isAdmin !== true) {
      const schoolIds = ((memberships || []) as Membership[]).map((membership) => membership.school_id).filter(Boolean) as string[];
      if (!schoolIds.length) {
        setSchools([]);
        setError("Your account does not have an active school assignment. Ask an administrator to add your school access.");
        setLoading(false);
        return;
      }
      schoolQuery = schoolQuery.in("id", schoolIds);
    }

    const { data: schoolData, error: schoolError } = await schoolQuery;
    if (schoolError) setError(schoolError.message);
    const availableSchools = (schoolData || []) as School[];
    setSchools(availableSchools);
    if (availableSchools.length) {
      const { data: profile } = await db.from("user_profiles").select("active_school_id").eq("user_id", authData.user.id).maybeSingle();
      const preferred = availableSchools.find((school) => school.id === profile?.active_school_id) || availableSchools[0];
      setSchoolId(preferred.id);
      setPublished(preferred.master_schedule_published);
    }
    setLoading(false);
  }, [db]);

  const loadStudents = useCallback(async () => {
    if (!schoolId) {
      setStudents([]);
      setStudentId("");
      return;
    }
    const { data, error: studentError } = await db.from("students")
      .select("id,school_id,name,grade_level,status,is_active,local_student_id")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("name");
    if (studentError) {
      setError(studentError.message);
      setStudents([]);
      return;
    }
    const activeStudents = ((data || []) as Student[]).filter((student) => !student.status || student.status === "active");
    setStudents(activeStudents);
    setStudentId((current) => activeStudents.some((student) => student.id === current) ? current : activeStudents[0]?.id || "");
    const school = schools.find((item) => item.id === schoolId);
    setPublished(Boolean(school?.master_schedule_published));
  }, [db, schoolId, schools]);

  const loadSchedule = useCallback(async () => {
    if (!studentId || !published) {
      setSchedule([]);
      setPeriods([]);
      setTeachers([]);
      return;
    }
    setScheduleLoading(true);
    setError("");
    const { data, error: scheduleError } = await db.from("student_schedule_entries")
      .select("id,course_name,room,class_period_id,teacher_id,school_year")
      .eq("student_id", studentId)
      .eq("school_year", year)
      .eq("is_active", true);
    if (scheduleError) {
      setError(scheduleError.message);
      setSchedule([]);
      setScheduleLoading(false);
      return;
    }
    const entries = (data || []) as ScheduleEntry[];
    const periodIds = Array.from(new Set(entries.map((entry) => entry.class_period_id).filter(Boolean)));
    const teacherIds = Array.from(new Set(entries.map((entry) => entry.teacher_id).filter(Boolean))) as string[];
    const [periodResult, teacherResult] = await Promise.all([
      periodIds.length ? db.from("class_periods").select("id,name,sort_order,start_time,end_time").in("id", periodIds) : Promise.resolve({ data: [], error: null }),
      teacherIds.length ? db.from("teachers").select("id,name").in("id", teacherIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (periodResult.error || teacherResult.error) setError((periodResult.error || teacherResult.error).message);
    setSchedule(entries);
    setPeriods((periodResult.data || []) as Period[]);
    setTeachers((teacherResult.data || []) as Teacher[]);
    setScheduleLoading(false);
  }, [db, studentId, year, published]);

  useEffect(() => { void loadAccess(); }, [loadAccess]);
  useEffect(() => { if (signedIn) void loadStudents(); }, [signedIn, loadStudents]);
  useEffect(() => { if (signedIn) void loadSchedule(); }, [signedIn, loadSchedule]);

  const periodMap = useMemo(() => new Map(periods.map((period) => [period.id, period])), [periods]);
  const teacherMap = useMemo(() => new Map(teachers.map((teacher) => [teacher.id, teacher])), [teachers]);
  const orderedSchedule = useMemo(() => [...schedule].sort((a, b) =>
    (periodMap.get(a.class_period_id)?.sort_order ?? 999) - (periodMap.get(b.class_period_id)?.sort_order ?? 999)
  ), [schedule, periodMap]);

  async function signOut() {
    await db.auth.signOut();
    window.location.href = "/admin/login";
  }

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <div className={styles.brand}><span className={styles.logo}>✦</span><div><b>Student Schedule Lookup</b><small>AUTHORIZED, READ-ONLY VIEW</small></div></div>
        {signedIn ? <button type="button" className={styles.demo} onClick={signOut}>Sign out · {userEmail}</button> : <span className={styles.demo}>SIGN-IN REQUIRED</span>}
      </header>
      <div className={styles.wrap}>
        <section className={styles.hero}>
          <div><small>STUDENT SCHEDULING</small><h1>Student Schedules</h1><p>Review published student schedules, class periods, teachers, and rooms.</p></div>
          <label>School year<select value={year} onChange={(event) => setYear(event.target.value)}>{years.map((item) => <option key={item}>{item}</option>)}</select></label>
        </section>

        {!signedIn && !loading && <div className={styles.notice}>Sign in with your school account to view student records. Access is limited by your ElevatEd school permissions.</div>}
        {!signedIn && !loading && <section className={styles.group}><h3>Sign in to continue</h3><p>Student names and schedules are not available in public preview mode.</p><Link href="/admin/login">Go to secure sign in →</Link></section>}
        {loading && <div className={styles.notice}>Checking your school access…</div>}
        {error && <div className={styles.notice} role="alert">{error}</div>}

        {signedIn && !loading && <>
          {schools.length > 0 && <section className={styles.hero}>
            <div><small>AUTHORIZED CAMPUS</small><h2>{selectedSchool?.name || "Select a campus"}</h2><p>{students.length} active student records available to your account.</p></div>
            <label>Campus<select value={schoolId} onChange={(event) => { const nextId = event.target.value; setSchoolId(nextId); setPublished(Boolean(schools.find((school) => school.id === nextId)?.master_schedule_published)); }}>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label>
          </section>}
          {!schools.length && !error && <div className={styles.notice}>No active campus access is assigned to this account yet.</div>}
          {selectedSchool && !published && <div className={styles.notice}>The Master Schedule for {selectedSchool.name} has not been published by an administrator. Student schedules remain hidden until publication.</div>}
          {selectedSchool && published && <>
            <section className={styles.hero}>
              <div><small>STUDENT LOOKUP</small><h2>Find a student</h2><p>Only active students visible to your account are listed.</p></div>
              <label>Student<select value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Choose a student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name} · Grade {student.grade_level || "—"}</option>)}</select></label>
            </section>
            {selectedStudent && <section className={styles.profile}>
              <div><small>STUDENT</small><b>{selectedStudent.name}</b></div>
              <div><small>GRADE</small><b>{selectedStudent.grade_level || "—"}</b></div>
              <div><small>STUDENT ID</small><b>{selectedStudent.local_student_id || "—"}</b></div>
              <div><small>SCHOOL YEAR</small><b>{year}</b></div>
            </section>}
            <div className={styles.heading}><div><h2>{selectedStudent ? `${selectedStudent.name}’s schedule` : "Student schedule"}</h2><p>Published course assignments, teacher names, rooms, and class times.</p></div><span className={styles.muted}>{orderedSchedule.length} PERIODS</span></div>
            {scheduleLoading ? <div className={styles.notice}>Loading schedule…</div> : !selectedStudent ? <div className={styles.notice}>No active students are currently available at this campus.</div> : !orderedSchedule.length ? <div className={styles.notice}>No schedule entries were found for this student and school year. No sample records are being substituted.</div> :
              <div className={styles.schedule}>{orderedSchedule.map((entry, index) => {
                const period = periodMap.get(entry.class_period_id);
                return <article className={styles.classRow} key={entry.id}>
                  <div className={styles.period}><small>PERIOD</small><b>{String(period?.sort_order ?? index + 1).padStart(2, "0")}</b></div>
                  <div className={styles.course}><b>{entry.course_name || "Course not named"}</b><small>{teacherMap.get(entry.teacher_id || "")?.name || "Teacher not assigned"} · Room {entry.room || "TBD"}</small></div>
                  <time>{period ? `${formatTime(period.start_time)} – ${formatTime(period.end_time)}` : "Period time not set"}</time>
                </article>;
              })}</div>}
          </>}
        </>}
        <footer className={styles.footer}>ELEVATED · SECURE STUDENT SCHEDULES · NO DEMONSTRATION STUDENT DATA</footer>
      </div>
    </main>
  );
}
