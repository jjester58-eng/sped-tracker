"use client";

import { useState } from "react";
import { useSupabase } from "@/lib/useSupabase";

export default function StudentLoginPage() {
  const supabase = useSupabase() as any;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function signIn() {
    setLoading(true);
    setError("");
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/student/callback` },
    });
    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f8fafc", display: "grid", placeItems: "center", padding: 24 }}>
      <section style={{ width: "100%", maxWidth: 440, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 20, padding: 36, boxShadow: "0 12px 36px rgba(15,23,42,.07)" }}>
        <div style={{ color: "#6d28d9", fontSize: ".78rem", fontWeight: 800, letterSpacing: ".12em" }}>ELEVATED · STUDENT PORTAL</div>
        <h1 style={{ color: "#0f172a", fontSize: "1.9rem", margin: "12px 0 8px" }}>Student sign in</h1>
        <p style={{ color: "#64748b", lineHeight: 1.6 }}>Use your school Google account. ElevatEd matches your verified school email to your active student record. You will only be able to view your own information.</p>
        {error && <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: 12, borderRadius: 10, margin: "16px 0" }}>{error}</div>}
        <button onClick={signIn} disabled={loading} style={{ width: "100%", marginTop: 18, padding: 14, borderRadius: 10, border: 0, background: "#2563eb", color: "#fff", fontWeight: 750, cursor: "pointer" }}>
          {loading ? "Connecting to Google…" : "Continue with school Google account"}
        </button>
        <p style={{ color: "#64748b", fontSize: ".84rem", marginTop: 18 }}>If your account cannot be matched, ask your school office to verify the email address on your student record.</p>
      </section>
    </main>
  );
}
