"use client";

import { FormEvent, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";

type ScheduleDemandRow = {
  section: string;
  item: string;
  aDay: string;
  bDay: string;
  startTime: string;
  endTime: string;
  studentRequests: number;
  targetSize: number;
  maxSections: number;
};

export default function ScheduleAssistant({
  schoolId,
  schoolYear,
  demandRows,
}: {
  schoolId: string;
  schoolYear: string;
  demandRows: ScheduleDemandRow[];
}) {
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
    setError("");
    setAnswer("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Sign in with an administrator account to use the assistant.");

      const response = await fetch("/api/admin/schedule-assistant", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ question: prompt, schoolId, schoolYear, demandRows }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The assistant could not answer right now.");
      setAnswer(result.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The assistant could not answer right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="schedule-assistant-title" style={{ background: "#f5f3ff", border: "1px solid #ddd6fe", borderRadius: 16, padding: 20, marginBottom: 20 }}>
      <div style={{ marginBottom: 14 }}>
        <p style={{ color: "#6d28d9", fontSize: 12, fontWeight: 800, letterSpacing: ".08em", margin: "0 0 5px" }}>AI SCHEDULE ASSISTANT</p>
        <h2 id="schedule-assistant-title" style={{ color: "#1e1b4b", fontSize: 20, margin: "0 0 6px" }}>Ask about this year’s schedule</h2>
        <p style={{ color: "#4b5563", fontSize: 14, margin: 0 }}>It reviews the recorded schedule and the course-demand plan saved in this browser for {schoolYear}. It can flag staffing needs and scheduling questions, but it cannot validate missing school rules or change the schedule.</p>
      </div>
      <form onSubmit={ask}>
        <label htmlFor="schedule-assistant-question" style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>What would you like to review?</label>
        <textarea
          id="schedule-assistant-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={1200}
          rows={3}
          placeholder="For example: Which staff are unrecorded during Period 4, and what information should I check before assigning coverage?"
          style={{ background: "white", border: "1px solid #cbd5e1", borderRadius: 10, boxSizing: "border-box", display: "block", font: "inherit", padding: 12, resize: "vertical", width: "100%" }}
        />
        <div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
          <button type="submit" disabled={loading || !question.trim()} style={{ background: loading ? "#6b7280" : "#6d28d9", border: 0, borderRadius: 9, color: "white", cursor: loading ? "wait" : "pointer", fontWeight: 700, padding: "10px 14px" }}>
            {loading ? "Reviewing schedule…" : "Ask assistant"}
          </button>
          <span style={{ color: "#6b7280", fontSize: 12 }}>Your question and a summary of course labels, schedule slots, and aggregate request counts are sent to AI Gateway. Do not include student or personal details.</span>
        </div>
      </form>
      {error && <p role="alert" style={{ background: "#fef2f2", borderRadius: 8, color: "#991b1b", margin: "14px 0 0", padding: 10 }}>{error}</p>}
      {answer && <div role="status" style={{ background: "white", border: "1px solid #e5e7eb", borderRadius: 10, color: "#1f2937", lineHeight: 1.55, marginTop: 16, padding: 14, whiteSpace: "pre-wrap" }}><strong style={{ color: "#4c1d95" }}>Schedule review</strong><p style={{ marginBottom: 0 }}>{answer}</p></div>}
    </section>
  );
}
