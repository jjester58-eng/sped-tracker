"use client";

import Link from "next/link";
import { useState } from "react";
import InclusionProgressAssistant from "../InclusionProgressAssistant";

const years = ["2026-27", "2027-28", "2028-29"];

export default function InclusionAssistantPage() {
  const [schoolYear, setSchoolYear] = useState("2026-27");

  return (
    <main style={{ background: "#f1f5f9", color: "#0f172a", minHeight: "100vh", padding: "28px 18px" }}>
      <div style={{ margin: "0 auto", maxWidth: 980 }}>
        <header style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <Link href="/inclusion-support" style={{ color: "#4f46e5", fontSize: 14, fontWeight: 700, textDecoration: "none" }}>← Inclusion Support</Link>
            <p style={{ color: "#6d28d9", fontSize: 12, fontWeight: 800, letterSpacing: ".08em", margin: "16px 0 4px" }}>STAFF WORKSPACE</p>
            <h1 style={{ fontSize: 30, margin: 0 }}>Progress Review &amp; Goal Drafting</h1>
            <p style={{ color: "#64748b", lineHeight: 1.55, margin: "7px 0 0" }}>Review recorded evidence for students assigned to your active inclusion sections.</p>
          </div>
          <label style={{ color: "#475569", display: "grid", fontSize: 12, fontWeight: 700, gap: 5 }}>
            School year
            <select value={schoolYear} onChange={event => setSchoolYear(event.target.value)} style={{ background: "white", border: "1px solid #cbd5e1", borderRadius: 9, color: "#0f172a", font: "inherit", minWidth: 130, padding: 10 }}>
              {years.map(year => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
        </header>

        <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 12, color: "#7c2d12", fontSize: 13, lineHeight: 1.55, marginBottom: 16, padding: 14 }}>
          AI suggestions are drafts for qualified staff and the IEP team. Confirm every fact against the source record. The assistant does not make eligibility, service, placement, or final IEP decisions.
        </div>
        <InclusionProgressAssistant schoolYear={schoolYear} />
        <footer style={{ color: "#94a3b8", fontSize: 12, padding: 20, textAlign: "center" }}>SPED TRACKER · STAFF ACCESS IS LIMITED TO ACTIVE INCLUSION ASSIGNMENTS</footer>
      </div>
    </main>
  );
}
