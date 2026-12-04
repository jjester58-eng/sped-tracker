"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useSupabase } from "@/lib/useSupabase";

type Membership = {
  role: string;
  school_id: string | null;
  district_id: string;
  enabled_modules: string[] | null;
};

function destinationFor(role: string, isPlatformAdmin: boolean) {
  if (isPlatformAdmin) return "/platform-admin";
  switch (role) {
    case "district_admin":
    case "school_admin":
      return "/admin";
    case "scheduler":
      return "/master-schedule";
    case "counselor":
      return "/course-selection-admin";
    case "case_manager":
      return "/case-manager";
    case "data_entry":
    case "teacher":
    case "paraprofessional":
      return "/teacher";
    case "inclusion_support":
      return "/inclusion-support";
    case "viewer":
      return "/student-scheduler";
    default:
      return "/";
  }
}

export default function StaffLoginPage() {
  const supabase = useSupabase() as any;
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function signInWithGoogle() {
    setError("");
    setGoogleLoading(true);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/staff/callback` },
    });
    if (oauthError) { setError(oauthError.message); setGoogleLoading(false); }
  }

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (signInError) throw signInError;
      if (!data?.user || !data?.session) throw new Error("Sign-in could not be completed.");

      const [{ data: platformAdmin, error: platformError }, { data: admin, error: adminError }, { data: memberships, error: membershipError }] = await Promise.all([
        supabase.rpc("is_platform_admin"),
        supabase.rpc("is_admin"),
        supabase.from("user_memberships")
          .select("role,school_id,district_id,enabled_modules")
          .eq("user_id", data.user.id)
          .eq("is_active", true),
      ]);

      if (platformError || adminError || membershipError) {
        await supabase.auth.signOut();
        throw new Error("We could not verify your ElevatEd access. Contact your district administrator.");
      }

      const activeMemberships = (memberships || []) as Membership[];
      if (platformAdmin !== true && admin !== true && activeMemberships.length === 0) {
        await supabase.auth.signOut();
        throw new Error("Your account is signed in, but it does not have an active ElevatEd staff assignment. Ask an administrator to grant access.");
      }

      const preferred = activeMemberships.find((item) => item.school_id) || activeMemberships[0];
      const destination = destinationFor(preferred?.role || "viewer", platformAdmin === true);
      router.replace(destination);
      router.refresh();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in. Check your credentials and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f8fafc", display: "grid", placeItems: "center", padding: "1.5rem" }}>
      <form onSubmit={handleLogin} style={{ width: "100%", maxWidth: 440, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 20, padding: "2.25rem", boxShadow: "0 12px 36px rgba(15,23,42,.07)" }}>
        <div style={{ color: "#6d28d9", fontSize: ".78rem", fontWeight: 800, letterSpacing: ".12em", marginBottom: 12 }}>ELEVATED · STAFF ACCESS</div>
        <h1 style={{ color: "#0f172a", fontSize: "1.8rem", margin: "0 0 .5rem", fontWeight: 800 }}>Welcome back</h1>
        <p style={{ color: "#64748b", lineHeight: 1.55, margin: "0 0 1.5rem" }}>Sign in with your district-issued account. Your school and role permissions determine which workspaces you can access.</p>
        {error && <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 10, padding: 12, marginBottom: 16, fontSize: ".9rem" }}>{error}</div>}
        <button type="button" onClick={signInWithGoogle} disabled={googleLoading || loading} style={{ width: "100%", padding: 14, border: "1px solid #cbd5e1", borderRadius: 10, background: "#fff", color: "#0f172a", fontWeight: 750, marginBottom: 18, cursor: "pointer" }}>
          {googleLoading ? "Redirecting to Google…" : "Continue with Google Workspace"}
        </button>
        <div style={{ textAlign: "center", color: "#94a3b8", fontSize: ".8rem", marginBottom: 16 }}>OR SIGN IN WITH EMAIL</div>
        <label htmlFor="staff-email" style={{ display: "block", color: "#334155", fontWeight: 650, fontSize: ".9rem", marginBottom: 6 }}>District email</label>
        <input id="staff-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@schooldistrict.org" style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 10, marginBottom: 16, color: "#0f172a", background: "#fff" }} />
        <label htmlFor="staff-password" style={{ display: "block", color: "#334155", fontWeight: 650, fontSize: ".9rem", marginBottom: 6 }}>Password</label>
        <input id="staff-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 10, marginBottom: 20, color: "#0f172a", background: "#fff" }} />
        <button type="submit" disabled={loading} style={{ width: "100%", padding: 14, border: 0, borderRadius: 10, background: "#2563eb", color: "#fff", fontWeight: 750, cursor: loading ? "wait" : "pointer", opacity: loading ? .7 : 1 }}>
          {loading ? "Verifying access…" : "Sign in to ElevatEd"}
        </button>
        <p style={{ color: "#64748b", fontSize: ".82rem", lineHeight: 1.5, margin: "18px 0 0" }}>New to ElevatEd? <Link href="/register" style={{ color: "#2563eb" }}>Create a staff account</Link>. Need administrator access? <Link href="/admin/login" style={{ color: "#2563eb" }}>Administrator sign-in</Link></p>
      </form>
    </main>
  );
}
