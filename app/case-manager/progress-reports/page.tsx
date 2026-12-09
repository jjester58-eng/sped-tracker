"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";
import IEPProgressReportCenter from "@/app/components/IEPProgressReportCenter";

type Student = { id: string; name: string; grade_level: string | null; is_active?: boolean | null };
type Goal = { id: string; student_id: string; goal_number: number | null; goal_description: string; subject: string | null };
type ProgressEntry = {
  id: string;
  student_id: string;
  goal_id: string | null;
  progress_notes: string | null;
  review_date: string | null;
  created_at: string | null;
  accommodations_used: string | null;
};

export default function IEPProgressReportsPage() {
  const supabase = useSupabase();
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [reports, setReports] = useState<ProgressEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const { data, error: loadError } = await supabase
        .from("students")
        .select("id, name, grade_level, is_active")
        .order("name");
      if (!active) return;
      if (loadError) setError(loadError.message);
      const available = (data || []).filter((student: Student) => student.is_active !== false);
      setStudents(available);
      if (available.length) setStudentId(available[0].id);
      setLoading(false);
    };
    load();
    return () => { active = false; };
  }, [supabase]);

  const loadStudentData = useCallback(async (id: string) => {
    if (!id) return;
    const currentRequestId = ++requestId.current;
    setDetailsLoading(true);
    setError("");
    setGoals([]);
    setReports([]);
    try {
      const [goalResult, progressResult] = await Promise.all([
        supabase.from("goals").select("id, student_id, goal_number, goal_description, subject").eq("student_id", id).order("goal_number", { ascending: true }),
        supabase.from("weekly_progress").select("id, student_id, goal_id, progress_notes, review_date, created_at, accommodations_used").eq("student_id", id).order("created_at", { ascending: true }),
      ]);
      if (requestId.current !== currentRequestId) return;
      if (goalResult.error) throw goalResult.error;
      if (progressResult.error) throw progressResult.error;
      setGoals((goalResult.data || []) as Goal[]);
      setReports((progressResult.data || []) as ProgressEntry[]);
    } catch (loadError: any) {
      if (requestId.current !== currentRequestId) return;
      setError(loadError?.message || "Unable to load this student's progress records.");
    } finally {
      if (requestId.current === currentRequestId) setDetailsLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (studentId) loadStudentData(studentId);
    return () => { requestId.current += 1; };
  }, [studentId, loadStudentData]);

  const selectedStudent = students.find((student) => student.id === studentId);

  return (
    <main className="progress-report-page" style={{ minHeight: "100vh", background: "#f8fafc", padding: "2rem 1.25rem", color: "#0f172a" }}>
      <div style={{ maxWidth: "72rem", margin: "0 auto" }}>
        <a href="/case-manager" style={{ color: "#4338ca", fontSize: ".85rem", fontWeight: 700, textDecoration: "none" }}>← Back to Case Manager Workspace</a>
        <header style={{ margin: "1rem 0 1.35rem", background: "#fff", border: "1px solid #e2e8f0", borderRadius: "1rem", padding: "1.4rem" }}>
          <div style={{ color: "#4338ca", fontSize: ".72rem", fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase" }}>ElevatEd · Special Education</div>
          <h1 style={{ color: "#0f172a", margin: ".25rem 0", fontSize: "1.7rem", fontWeight: 850 }}>IEP Progress Reporting</h1>
          <p style={{ margin: 0, color: "#475569", fontSize: ".9rem" }}>Review goal-linked evidence by reporting period and prepare an editable draft for case manager review.</p>
          <div style={{ marginTop: "1rem", maxWidth: "28rem" }}>
            <label htmlFor="report-student" style={{ display: "block", color: "#334155", fontSize: ".8rem", fontWeight: 700, marginBottom: ".35rem" }}>Select student</label>
            <select id="report-student" value={studentId} onChange={(event) => setStudentId(event.target.value)} disabled={loading || !students.length} style={{ width: "100%", padding: ".7rem .8rem", border: "1px solid #cbd5e1", borderRadius: ".6rem", background: "#fff", color: "#0f172a" }}>
              {students.map((student) => <option key={student.id} value={student.id}>{student.name} · Grade {student.grade_level || "N/A"}</option>)}
            </select>
          </div>
        </header>
        {loading && <p style={{ color: "#64748b" }}>Loading student roster…</p>}
        {detailsLoading && <p style={{ color: "#64748b" }}>Loading goals and progress evidence…</p>}
        {error && <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", padding: ".8rem 1rem", borderRadius: ".6rem", marginBottom: "1rem" }}>{error}</div>}
        {!loading && !students.length && <div style={{ background: "#fff", padding: "1.5rem", border: "1px dashed #cbd5e1", borderRadius: ".8rem", color: "#475569" }}>No active students are available to this account.</div>}
        {selectedStudent && !detailsLoading && !error && <IEPProgressReportCenter key={selectedStudent.id} student={selectedStudent} goals={goals} reports={reports} />}
        <p style={{ color: "#64748b", fontSize: ".74rem", lineHeight: 1.5 }}>Access to student records is controlled by the existing Supabase session and row-level security policies. Use fictional data until district approval, privacy review, and production security validation are complete.</p>
      </div>
    </main>
  );
}
