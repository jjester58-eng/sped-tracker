"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSupabase } from "@/lib/useSupabase";

export default function RegisterPage() {
  const supabase = useSupabase() as any;
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password.length < 10) {
      setError("Use a password with at least 10 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=/login`;
      const { data, error: signupError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: { full_name: name.trim() },
        },
      });
      if (signupError) throw signupError;

      if (data?.session) {
        await supabase.auth.signOut();
      }
      setNotice("Your registration has been submitted. Check your email to confirm your account. An ElevatEd administrator must assign your district, campus, role, and access before you can view student information.");
      setPassword("");
      setConfirmPassword("");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to register this account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f8fafc", display: "grid", placeItems: "center", padding: "1.5rem" }}>
      <form onSubmit={register} style={{ width: "100%", maxWidth: 460, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 20, padding: "2.25rem", boxShadow: "0 12px 36px rgba(15,23,42,.07)" }}>
        <div style={{ color: "#6d28d9", fontSize: ".78rem", fontWeight: 800, letterSpacing: ".12em", marginBottom: 12 }}>ELEVATED · STAFF REGISTRATION</div>
        <h1 style={{ color: "#0f172a", fontSize: "1.8rem", margin: "0 0 .5rem", fontWeight: 800 }}>Create your account</h1>
        <p style={{ color: "#64748b", lineHeight: 1.55, margin: "0 0 1.5rem" }}>Register with your district email. Registration does not grant access to student records; your administrator must approve your school assignment and permissions.</p>
        {error && <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 10, padding: 12, marginBottom: 16, fontSize: ".9rem" }}>{error}</div>}
        {notice && <div role="status" style={{ background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e40af", borderRadius: 10, padding: 12, marginBottom: 16, fontSize: ".9rem" }}>{notice}</div>}
        <label htmlFor="full-name" style={{ display: "block", color: "#334155", fontWeight: 650, fontSize: ".9rem", marginBottom: 6 }}>Full name</label>
        <input id="full-name" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 10, marginBottom: 16, color: "#0f172a", background: "#fff" }} />
        <label htmlFor="register-email" style={{ display: "block", color: "#334155", fontWeight: 650, fontSize: ".9rem", marginBottom: 6 }}>District email</label>
        <input id="register-email" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 10, marginBottom: 16, color: "#0f172a", background: "#fff" }} />
        <label htmlFor="register-password" style={{ display: "block", color: "#334155", fontWeight: 650, fontSize: ".9rem", marginBottom: 6 }}>Password</label>
        <input id="register-password" type="password" required minLength={10} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 10, marginBottom: 16, color: "#0f172a", background: "#fff" }} />
        <label htmlFor="confirm-password" style={{ display: "block", color: "#334155", fontWeight: 650, fontSize: ".9rem", marginBottom: 6 }}>Confirm password</label>
        <input id="confirm-password" type="password" required minLength={10} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 10, marginBottom: 20, color: "#0f172a", background: "#fff" }} />
        <button type="submit" disabled={loading} style={{ width: "100%", padding: 14, border: 0, borderRadius: 10, background: "#2563eb", color: "#fff", fontWeight: 750, cursor: loading ? "wait" : "pointer", opacity: loading ? .7 : 1 }}>{loading ? "Submitting…" : "Create staff account"}</button>
        <p style={{ color: "#64748b", fontSize: ".84rem", margin: "18px 0 0" }}>Already registered? <Link href="/login" style={{ color: "#2563eb" }}>Sign in</Link></p>
      </form>
    </main>
  );
}
