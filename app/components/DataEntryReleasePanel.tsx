"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSupabase } from "@/lib/useSupabase";

type StudentOption = { id: string; name: string };
type Assignment = {
  id: string;
  student_id: string | null;
  case_manager_id: string | null;
  data_entry_person_id: string | null;
  is_active: boolean;
  is_released: boolean;
  released_at: string | null;
  created_at: string | null;
};
type DataEntryPerson = { id: string; name: string | null };

export default function DataEntryReleasePanel({ students }: { students: StudentOption[] }) {
  const supabase = useSupabase();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [people, setPeople] = useState<DataEntryPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const studentNames = useMemo(() => new Map(students.map((student) => [student.id, student.name])), [students]);
  const personNames = useMemo(() => new Map(people.map((person) => [person.id, person.name || "Assigned staff member"])), [people]);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: assignmentError } = await (supabase as any)
      .from("data_entry_assignments")
      .select("id, student_id, case_manager_id, data_entry_person_id, is_active, is_released, released_at, created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (assignmentError) {
      setError("Unable to load data-entry assignments. Check your case-manager permissions.");
      setAssignments([]);
      setPeople([]);
      setLoading(false);
      return;
    }

    const rows = (data ?? []) as Assignment[];
    setAssignments(rows);
    const personIds = Array.from(new Set(rows.map((row) => row.data_entry_person_id).filter(Boolean))) as string[];
    if (personIds.length) {
      const { data: peopleData, error: peopleError } = await (supabase as any)
        .from("data_entry_people")
        .select("id, name")
        .in("id", personIds);
      if (peopleError) {
        setPeople([]);
      } else {
        setPeople((peopleData ?? []) as DataEntryPerson[]);
      }
    } else {
      setPeople([]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const toggleRelease = async (assignment: Assignment) => {
    setSavingId(assignment.id);
    setError(null);
    setNotice(null);
    const { error: releaseError } = await (supabase as any).rpc("set_data_entry_assignment_release", {
      p_assignment_id: assignment.id,
      p_release: !assignment.is_released,
    });
    if (releaseError) {
      setError(releaseError.message || "The access change could not be saved.");
    } else {
      setNotice(assignment.is_released ? "Data-entry access revoked." : "Data-entry access released.");
      await loadAssignments();
    }
    setSavingId(null);
  };

  return (
    <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "1rem", padding: "1.25rem 1.5rem", marginBottom: "1.5rem", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
        <div>
          <h2 style={{ margin: 0, color: "#0f172a", fontSize: "1.1rem", fontWeight: 800 }}>Staff data-entry access</h2>
          <p style={{ margin: "0.25rem 0 0", color: "#64748b", fontSize: "0.86rem" }}>Release access only after reviewing each assignment. Revoking access takes effect in the database.</p>
        </div>
        <button type="button" onClick={() => void loadAssignments()} disabled={loading} style={{ border: "1px solid #cbd5e1", background: "#fff", color: "#334155", borderRadius: "0.55rem", padding: "0.5rem 0.8rem", fontWeight: 600, cursor: loading ? "wait" : "pointer" }}>
          Refresh
        </button>
      </div>
      {error && <p role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", padding: "0.65rem 0.8rem", borderRadius: "0.5rem" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "0.65rem 0.8rem", borderRadius: "0.5rem" }}>{notice}</p>}
      {loading ? (
        <p style={{ color: "#64748b", padding: "0.75rem 0" }}>Loading assignments…</p>
      ) : assignments.length === 0 ? (
        <p style={{ color: "#64748b", padding: "0.75rem 0" }}>No active data-entry assignments are available for this account.</p>
      ) : (
        <div style={{ display: "grid", gap: "0.65rem" }}>
          {assignments.map((assignment) => {
            const person = assignment.data_entry_person_id ? personNames.get(assignment.data_entry_person_id) : null;
            const student = assignment.student_id ? studentNames.get(assignment.student_id) : null;
            const scope = assignment.student_id ? (student || "Assigned student") : "All students on the assigned case-manager caseload";
            return (
              <div key={assignment.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", border: "1px solid #e2e8f0", borderRadius: "0.75rem", padding: "0.85rem 1rem" }}>
                <div>
                  <div style={{ color: "#0f172a", fontWeight: 700 }}>{person || "Unlinked staff account"}</div>
                  <div style={{ color: "#64748b", fontSize: "0.83rem", marginTop: "0.2rem" }}>{scope}</div>
                  <div style={{ color: assignment.is_released ? "#166534" : "#92400e", fontSize: "0.78rem", fontWeight: 700, marginTop: "0.3rem" }}>{assignment.is_released ? "Access released" : "Awaiting case-manager release"}</div>
                </div>
                <button type="button" onClick={() => void toggleRelease(assignment)} disabled={savingId === assignment.id || !assignment.data_entry_person_id} style={{ border: "1px solid #cbd5e1", background: assignment.is_released ? "#fff7ed" : "#eff6ff", color: assignment.is_released ? "#9a3412" : "#1d4ed8", borderRadius: "0.55rem", padding: "0.55rem 0.85rem", fontWeight: 700, cursor: savingId === assignment.id ? "wait" : "pointer", opacity: !assignment.data_entry_person_id ? 0.5 : 1 }}>
                  {savingId === assignment.id ? "Saving…" : assignment.is_released ? "Revoke access" : "Release access"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
