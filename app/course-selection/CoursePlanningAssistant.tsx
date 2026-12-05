"use client";

import { FormEvent, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";

export default function CoursePlanningAssistant({ schoolYear }: { schoolYear: string }) {
  const supabase = useSupabase();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || loading) return;

    setLoading(true);
    setAnswer("");
    setError("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Sign in with your student account to use the assistant.");

      const response = await fetch("/api/student/course-assistant", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ question: prompt, schoolYear }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The assistant could not answer right now.");
      setAnswer(result.answer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The assistant could not answer right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="course-planning-assistant-title" style={{ ...{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 16, padding: 20, marginBottom: 16 } }}>
      <p style={{ color: "#1d4ed8", fontSize: 12, fontWeight: 800, letterSpacing: ".08em", margin: "0 0 5px" }}>AI COURSE PLANNING ASSISTANT</p>
      <h2 id="course-planning-assistant-title" style={{ color: "#172554", fontSize: 20, margin: "0 0 6px" }}>Explore next year’s options</h2>
      <p style={{ color: "#475569", fontSize: 14, lineHeight: 1.55, margin: "0 0 14px" }}>
        It can explain courses using your recorded course history and this year’s catalog. It offers ideas to discuss with your counselor; it does not submit requests or decide graduation requirements.
      </p>
      <form onSubmit={ask}>
        <label htmlFor="course-planning-assistant-question" style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>What would you like help comparing?</label>
        <textarea
          id="course-planning-assistant-question"
          value={question}
          onChange={event => setQuestion(event.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="For example: Which science courses are options for next year, and what prerequisites should I ask my counselor about?"
          style={{ background: "white", border: "1px solid #cbd5e1", borderRadius: 10, boxSizing: "border-box", display: "block", font: "inherit", padding: 12, resize: "vertical", width: "100%" }}
        />
        <div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
          <button type="submit" disabled={loading || !question.trim()} style={{ background: loading ? "#64748b" : "#2563eb", border: 0, borderRadius: 9, color: "white", cursor: loading ? "wait" : "pointer", fontWeight: 700, padding: "10px 14px" }}>
            {loading ? "Reviewing course options…" : "Ask assistant"}
          </button>
          <span style={{ color: "#64748b", fontSize: 12 }}>Only your course history and the school catalog are used. Your name, student ID, IEP, and staff notes are not sent. Do not include identifying details in your question.</span>
        </div>
      </form>
      {error && <p role="alert" style={{ background: "#fef2f2", borderRadius: 8, color: "#991b1b", margin: "14px 0 0", padding: 10 }}>{error}</p>}
      {answer && <div role="status" style={{ background: "white", border: "1px solid #dbeafe", borderRadius: 10, color: "#1e293b", lineHeight: 1.55, marginTop: 16, padding: 14, whiteSpace: "pre-wrap" }}><strong style={{ color: "#1d4ed8" }}>Course-planning ideas</strong><p style={{ marginBottom: 0 }}>{answer}</p></div>}
    </section>
  );
}
