"use client";

import { FormEvent, useEffect, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";

type AssignedStudent = { student_id: string; student_name: string; grade_level: string | null };

export default function InclusionProgressAssistant({ schoolYear }: { schoolYear: string }) {
  const supabase = useSupabase() as any;
  const [students, setStudents] = useState<AssignedStudent[]>([]);
  const [studentId, setStudentId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadAssignedStudents() {
      setLoadingList(true);
      setError("");
      const { data, error: listError } = await supabase.rpc("inclusion_ai_students", {
        p_school_year: schoolYear,
      });
      if (cancelled) return;
      if (listError) {
        setError("Your assigned student list could not be verified. Sign in with your school account or contact your administrator.");
        setStudents([]);
      } else {
        const rows = (data || []) as AssignedStudent[];
        if (rows.length > 500) {
          setError("Your assigned student list is too large to validate safely. Contact your administrator.");
          setStudents([]);
        } else {
          setStudents(rows);
          setStudentId(current => rows.some(student => student.student_id === current) ? current : rows[0]?.student_id || "");
        }
      }
      setLoadingList(false);
    }
    void loadAssignedStudents();
    return () => { cancelled = true; };
  }, [schoolYear, supabase]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = question.trim();
    if (!studentId || !prompt || asking) return;
    setAsking(true);
    setAnswer("");
    setError("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Sign in with your school account to use the assistant.");
      const response = await fetch("/api/inclusion/assistant", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ studentId, schoolYear, question: prompt }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The assistant could not answer right now.");
      setAnswer(result.answer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The assistant could not answer right now.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <section aria-labelledby="inclusion-ai-title" style={{ background: "#f5f3ff", border: "1px solid #ddd6fe", borderRadius: 16, padding: 20, margin: "18px 0" }}>
      <p style={{ color: "#6d28d9", fontSize: 12, fontWeight: 800, letterSpacing: ".08em", margin: "0 0 5px" }}>INCLUSION SUPPORT ASSISTANT</p>
      <h2 id="inclusion-ai-title" style={{ color: "#2e1065", fontSize: 20, margin: "0 0 6px" }}>Review progress and draft goal language</h2>
      <p style={{ color: "#475569", fontSize: 14, lineHeight: 1.55, margin: "0 0 14px" }}>
        The assistant can summarize recorded progress and suggest draft, measurable IEP goal language for your team to review. It cannot save goals or make decisions about eligibility, services, or placement.
      </p>
      {loadingList ? <p role="status">Checking your assigned students…</p> : students.length ? (
        <form onSubmit={ask}>
          <label htmlFor="inclusion-ai-student" style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Assigned student</label>
          <select id="inclusion-ai-student" value={studentId} onChange={event => setStudentId(event.target.value)} style={{ background: "white", border: "1px solid #cbd5e1", borderRadius: 9, display: "block", font: "inherit", marginBottom: 12, padding: 10, width: "100%" }}>
            {students.map(student => <option key={student.student_id} value={student.student_id}>{student.student_name}{student.grade_level ? " · Grade " + student.grade_level : ""}</option>)}
          </select>
          <label htmlFor="inclusion-ai-question" style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>What would you like help reviewing?</label>
          <textarea
            id="inclusion-ai-question"
            value={question}
            onChange={event => setQuestion(event.target.value)}
            maxLength={1200}
            rows={3}
            placeholder="For example: Summarize the recent evidence for this goal and suggest a measurable draft goal. Call out any baseline data that is missing."
            style={{ background: "white", border: "1px solid #cbd5e1", borderRadius: 10, boxSizing: "border-box", display: "block", font: "inherit", padding: 12, resize: "vertical", width: "100%" }}
          />
          <div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
            <button type="submit" disabled={asking || !question.trim()} style={{ background: asking ? "#64748b" : "#6d28d9", border: 0, borderRadius: 9, color: "white", cursor: asking ? "wait" : "pointer", fontWeight: 700, padding: "10px 14px" }}>
              {asking ? "Reviewing progress…" : "Review progress"}
            </button>
            <span style={{ color: "#64748b", fontSize: 12 }}>Only assigned students are listed. Names and IDs stay out of the model request. Do not include identifying details in your question.</span>
          </div>
        </form>
      ) : !error ? <p role="status">No students with an active inclusion assignment were found for {schoolYear}.</p> : null}
      {error && <p role="alert" style={{ background: "#fef2f2", borderRadius: 8, color: "#991b1b", margin: "14px 0 0", padding: 10 }}>{error}</p>}
      {answer && <div role="status" style={{ background: "white", border: "1px solid #ddd6fe", borderRadius: 10, color: "#1e293b", lineHeight: 1.55, marginTop: 16, padding: 14, whiteSpace: "pre-wrap" }}><strong style={{ color: "#6d28d9" }}>Draft for staff review</strong><p style={{ marginBottom: 0 }}>{answer}</p></div>}
    </section>
  );
}
