"use client";

import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import styles from "./master-grid.module.css";
import CsvDataTools from "../components/CsvDataTools";

type Lock = { id: string; kind: string; day: "Both" | "A Day" | "B Day"; period: string; details: string };
type SourceTeacher = { id: string; departments?: string; teacher?: string; targetLoad?: string; lockedInfo?: Lock[] };
type GridRow = {
  id: string; departments: string; teacher: string; room: string; campus: string; lunchWave: string;
  targetLoad: number; locks: Lock[]; cells: Record<string, string>;
};
type Slot = { id: string; title: string; time: string; detail: string; day: "daily" | "a" | "b"; period?: string; load: boolean };

const YEAR_OPTIONS = ["2026-27", "2027-28", "2028-29"];
const ASSIGNMENT_KEY = "spedtracker-teacher-course-assignments";
const GRID_KEY = "spedtracker-master-grid";
const SLOTS: Slot[] = [
  { id: "p1", title: "Period 1", time: "8:15–9:05", detail: "50m Daily", day: "daily", period: "P1", load: true },
  { id: "p2", title: "Period 2", time: "9:10–10:40", detail: "90m A-Day", day: "a", period: "P2", load: true },
  { id: "p3", title: "Period 3", time: "9:10–10:40", detail: "90m B-Day", day: "b", period: "P3", load: true },
  { id: "advisory", title: "Advisory", time: "10:45–11:20", detail: "35m Daily", day: "daily", load: false },
  { id: "p4", title: "Period 4", time: "11:25–1:30", detail: "A-Day + Lunch", day: "a", period: "P4", load: true },
  { id: "p5", title: "Period 5", time: "11:25–1:30", detail: "B-Day + Lunch", day: "b", period: "P5", load: true },
  { id: "p6", title: "Period 6", time: "1:35–3:05", detail: "90m A-Day", day: "a", period: "P6", load: true },
  { id: "p7", title: "Period 7", time: "1:35–3:05", detail: "90m B-Day", day: "b", period: "P7", load: true },
  { id: "p8", title: "Period 8", time: "3:10–4:00", detail: "50m Daily", day: "daily", period: "P8", load: true },
];

function makeRow(): GridRow {
  return { id: "grid-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7), departments: "", teacher: "", room: "", campus: "WHS", lunchWave: "", targetLoad: 6, locks: [], cells: {} };
}

function slotsForLock(lock: Lock): string[] {
  const period = Number(String(lock.period || "").replace(/[^0-9]/g, ""));
  if (!period) return [];
  if (period === 1 || period === 8) return ["p" + period];
  if (period === 2) return lock.day === "Both" ? ["p2", "p3"] : [lock.day === "B Day" ? "p3" : "p2"];
  if (period === 4) return lock.day === "Both" ? ["p4", "p5"] : [lock.day === "B Day" ? "p5" : "p4"];
  if (period === 6) return lock.day === "Both" ? ["p6", "p7"] : [lock.day === "B Day" ? "p7" : "p6"];
  if (period === 3 || period === 5 || period === 7) return ["p" + period];
  return [];
}

function fromAssignments(year: string): GridRow[] {
  try {
    const saved = localStorage.getItem(ASSIGNMENT_KEY + "-" + year);
    const teachers = saved ? JSON.parse(saved) as SourceTeacher[] : [];
    return teachers.map((teacher, index) => ({
      id: teacher.id || "grid-import-" + index,
      departments: teacher.departments || "",
      teacher: teacher.teacher || "",
      room: "", campus: "WHS", lunchWave: "",
      targetLoad: Math.max(0, Number(teacher.targetLoad) || 6),
      locks: Array.isArray(teacher.lockedInfo) ? teacher.lockedInfo : [],
      cells: {},
    }));
  } catch { return []; }
}

export default function MasterGridPage() {
  const [year, setYear] = useState("2026-27");
  const [rows, setRows] = useState<GridRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<{ rowId: string; slotId: string } | null>(null);
  const [editing, setEditing] = useState<{ rowId: string; slotId: string } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [clipboard, setClipboard] = useState<{ value: string; cut: boolean; source?: { rowId: string; slotId: string } } | null>(null);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [campusFilter, setCampusFilter] = useState("all");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(GRID_KEY + "-" + year);
      setRows(saved ? JSON.parse(saved) as GridRow[] : fromAssignments(year));
    } catch { setRows(fromAssignments(year)); }
    setSelected(null); setEditing(null); setLoaded(true);
  }, [year]);

  useEffect(() => {
    if (loaded) localStorage.setItem(GRID_KEY + "-" + year, JSON.stringify(rows));
  }, [rows, loaded, year]);

  const visibleRows = useMemo(() => rows.filter(row =>
    (campusFilter === "all" || row.campus === campusFilter) &&
    (!search.trim() || (row.teacher + " " + row.departments + " " + row.room).toLowerCase().includes(search.trim().toLowerCase()))
  ), [rows, search, campusFilter]);

  const gridCsvHeaders = ["Department(s)","Teacher Name","Room","Campus","Lunch Wave","Target Load","Locked Constraints (JSON)",...SLOTS.map(slot=>slot.title)];
  function importGridCsv(records:Record<string,string>[],mode:"append"|"replace"){
    const imported=records.map(record=>{
      const row=makeRow();
      row.departments=record["Department(s)"]||"";
      row.teacher=record["Teacher Name"]||"";
      row.room=record["Room"]||"";
      row.campus=record["Campus"]||"WHS";
      row.lunchWave=record["Lunch Wave"]||"";
      row.targetLoad=Math.max(0,Number(record["Target Load"])||6);
      try{const locks=JSON.parse(record["Locked Constraints (JSON)"]||"[]");if(Array.isArray(locks))row.locks=locks.map((lock:any)=>({id:"lock-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),kind:lock.kind||"Other",day:lock.day||"A Day",period:lock.period||"P1",details:lock.details||""}));}catch{}
      SLOTS.forEach(slot=>{const value=record[slot.title];if(value)row.cells[slot.id]=value;});
      return row;
    }).filter(row=>row.teacher.trim());
    setRows(current=>mode==="append"?[...current,...imported]:imported);
  }

  function updateRow(rowId: string, patch: Partial<GridRow>) {
    setRows(current => current.map(row => row.id === rowId ? { ...row, ...patch } : row));
  }

  function lockedValue(row: GridRow, slotId: string): string | null {
    const lock = row.locks.find(item => slotsForLock(item).includes(slotId));
    if (!lock) return null;
    return lock.details.trim() || (lock.kind === "Coaching" ? "COACH" : lock.kind.toUpperCase());
  }

  function beginEdit(row: GridRow, slot: Slot) {
    if (lockedValue(row, slot.id)) { setMessage("That period is locked by a teacher constraint. Remove or change the constraint on Teacher Course Assignments first."); return; }
    setSelected({ rowId: row.id, slotId: slot.id });
    setEditing({ rowId: row.id, slotId: slot.id });
    setEditValue(row.cells[slot.id] || "");
    setMessage("");
  }

  function saveEdit() {
    if (!editing) return;
    const row = rows.find(item => item.id === editing.rowId);
    if (row && lockedValue(row, editing.slotId)) { setMessage("This period is locked and cannot be edited."); setEditing(null); return; }
    if (/^athletics\s*\(/i.test(editValue.trim()) && !["p1", "p8"].includes(editing.slotId)) {
      setMessage("Athletics assignments are restricted to Period 1 or Period 8.");
      return;
    }
    updateRow(editing.rowId, { cells: { ...(row?.cells || {}), [editing.slotId]: editValue.trim() } });
    setEditing(null);
  }

  function updateCell(rowId: string, slotId: string, value: string) {
    const row = rows.find(item => item.id === rowId);
    if (!row || lockedValue(row, slotId)) return;
    if (/^athletics\s*\(/i.test(value.trim()) && !["p1", "p8"].includes(slotId)) {
      setMessage("Athletics assignments are restricted to Period 1 or Period 8.");
      return;
    }
    setRows(current => current.map(item => item.id === rowId
      ? { ...item, cells: { ...item.cells, [slotId]: value } }
      : item));
    setMessage("");
  }

  function handleCellKeyDown(event: ReactKeyboardEvent<HTMLInputElement>, rowIndex: number, slotId: string) {
    if (event.key === "Enter") {
      event.preventDefault();
      const next = visibleRows[rowIndex + 1];
      if (next) document.querySelector<HTMLInputElement>(`[data-grid-cell="${next.id}|${slotId}"]`)?.focus();
      else event.currentTarget.blur();
    }
  }

  function moveValue(source: { rowId: string; slotId: string }, destination: { rowId: string; slotId: string }, cut = false) {
    const sourceRow = rows.find(row => row.id === source.rowId);
    const destinationRow = rows.find(row => row.id === destination.rowId);
    if (!sourceRow || !destinationRow) return;
    if (source.rowId === destination.rowId && source.slotId === destination.slotId) return;
    if (destinationRow.cells[destination.slotId]) { setMessage("Move blocked: the destination already contains an assignment."); return; }
    if (lockedValue(destinationRow, destination.slotId)) { setMessage("Move blocked: the destination is a locked period."); return; }
    const value = sourceRow.cells[source.slotId] || "";
    if (!value) return;
    if (/^athletics\s*\(/i.test(value) && !["p1", "p8"].includes(destination.slotId)) {
      setMessage("Athletics assignments are restricted to Period 1 or Period 8.");
      return;
    }
    setRows(current => current.map(row => {
      if (row.id === source.rowId && row.id === destination.rowId) {
        const cells = { ...row.cells, [destination.slotId]: value };
        if (cut) delete cells[source.slotId];
        return { ...row, cells };
      }
      if (row.id === source.rowId && cut) { const cells = { ...row.cells }; delete cells[source.slotId]; return { ...row, cells }; }
      if (row.id === destination.rowId) return { ...row, cells: { ...row.cells, [destination.slotId]: value } };
      return row;
    }));
    setSelected(destination); setMessage(cut ? "Assignment moved." : "Assignment copied.");
  }

  function copySelected(cut: boolean) {
    if (!selected) return;
    const row = rows.find(item => item.id === selected.rowId);
    const value = row?.cells[selected.slotId] || "";
    if (!value) return;
    setClipboard({ value, cut, source: cut ? selected : undefined });
    setMessage(cut ? "Assignment ready to move. Select a destination and paste." : "Assignment copied. Select a destination and paste.");
  }

  function pasteSelected() {
    if (!selected || !clipboard) return;
    const destinationRow = rows.find(item => item.id === selected.rowId);
    if (!destinationRow || lockedValue(destinationRow, selected.slotId)) { setMessage("Paste blocked: the destination is locked."); return; }
    if (clipboard.cut && clipboard.source?.rowId === selected.rowId && clipboard.source?.slotId === selected.slotId) return;
    if (destinationRow.cells[selected.slotId] && !(clipboard.cut && clipboard.source?.rowId === selected.rowId && clipboard.source?.slotId === selected.slotId)) {
      setMessage("Paste blocked: the destination already contains an assignment.");
      return;
    }
    if (/^athletics\s*\(/i.test(clipboard.value) && !["p1", "p8"].includes(selected.slotId)) {
      setMessage("Athletics assignments are restricted to Period 1 or Period 8.");
      return;
    }
    if (clipboard.cut && clipboard.source) {
      const source = clipboard.source;
      setRows(current => current.map(row => {
        if (row.id === destinationRow.id && row.id === source.rowId) {
          const cells = { ...row.cells, [selected.slotId]: clipboard.value };
          delete cells[source.slotId];
          return { ...row, cells };
        }
        if (row.id === source.rowId) {
          const cells = { ...row.cells };
          delete cells[source.slotId];
          return { ...row, cells };
        }
        if (row.id === destinationRow.id) return { ...row, cells: { ...row.cells, [selected.slotId]: clipboard.value } };
        return row;
      }));
      setClipboard(null);
    } else {
      updateRow(destinationRow.id, { cells: { ...destinationRow.cells, [selected.slotId]: clipboard.value } });
    }
    setMessage("Assignment pasted. Load totals have been recalculated.");
  }

  useEffect(() => {
    function handleKeys(event: globalThis.KeyboardEvent) {
      if ((event.target as HTMLElement)?.tagName === "INPUT" || (event.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "c") { event.preventDefault(); copySelected(false); }
      if (event.key.toLowerCase() === "x") { event.preventDefault(); copySelected(true); }
      if (event.key.toLowerCase() === "v") { event.preventDefault(); pasteSelected(); }
    }
    window.addEventListener("keydown", handleKeys);
    return () => window.removeEventListener("keydown", handleKeys);
  });

  function refreshTeachers() {
    const incoming = fromAssignments(year);
    setRows(current => {
      const existing = new Map(current.map(row => [row.id, row]));
      return incoming.map(row => {
        const prior = existing.get(row.id);
        return prior ? { ...row, ...prior, departments: row.departments || prior.departments, teacher: row.teacher || prior.teacher, targetLoad: row.targetLoad, locks: row.locks } : row;
      }).concat(current.filter(row => !incoming.some(item => item.id === row.id)));
    });
    setMessage("Teacher list refreshed. Existing grid entries were preserved.");
  }

  function loadCount(row: GridRow) {
    return SLOTS.filter(slot => {
      if (!slot.load) return false;
      const lock = row.locks.find(item => slotsForLock(item).includes(slot.id));
      if (lock) return lock.kind === "Coaching";
      const value = (row.cells[slot.id] || "").trim().toLowerCase();
      return Boolean(value) && !["conf", "conference", "plc", "travel", "off", "off period", "coach"].includes(value);
    }).length;
  }

  return <main className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.header}>
        <div><span className={styles.kicker}>WEATHERFORD HIGH SCHOOL · GRADES 10–12</span><h1>Legacy Master Grid (Browser Storage)</h1><p>Legacy browser-only grid. This page does not read or write the campus master schedule database.</p></div>
        <label className={styles.yearPicker}>School year<select value={year} onChange={event => setYear(event.target.value)}>{YEAR_OPTIONS.map(item => <option key={item}>{item}</option>)}</select></label>
      </header>
      <div className={styles.instructions}>Legacy browser-only data. This page is not connected to Supabase and does not update the district master schedule. Use it only to review or recover entries saved in this browser.</div>
      <div className={styles.toolbar}>
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Filter teacher or department…" aria-label="Filter teacher or department" />
        <select value={campusFilter} onChange={event => setCampusFilter(event.target.value)} aria-label="Filter campus"><option value="all">All campuses</option><option>WHS</option><option>NGC</option><option>Outback</option><option>CTE</option></select>
        <button type="button" onClick={refreshTeachers}>↻ Refresh teacher assignments</button>
        <button type="button" onClick={() => setRows(current => [...current, makeRow()])}>＋ Add teacher row</button><CsvDataTools filename={"master-grid-with-teachers-"+year} headers={gridCsvHeaders} onImport={importGridCsv}/>
      </div>
      <div className={styles.instructions}>Click any open schedule cell and type directly. Press <b>Tab</b> to move across cells or <b>Enter</b> to move down the same period. Drag a populated cell to another open period. Use <b>Ctrl+C</b>, <b>Ctrl+X</b>, and <b>Ctrl+V</b> for copy, cut, and paste. Locked constraints cannot be overwritten.</div>
      {message && <div className={styles.message} role="status">{message}</div>}
      <div className={styles.tableWrap}>
        <table className={styles.grid}>
          <thead>
            <tr className={styles.groupRow}>
              <th colSpan={5}>WEATHERFORD HS (10–12)</th>
              <th>DAILY BOOKEND</th><th>A DAY BLOCK</th><th>B DAY BLOCK</th><th>DAILY ADVISORY</th><th>A DAY LUNCH BLOCK</th><th>B DAY LUNCH BLOCK</th><th>A DAY BLOCK</th><th>B DAY BLOCK</th><th>DAILY BOOKEND</th>
              <th colSpan={3}>DYNAMIC LOAD CHECK (EXCL. ADVISORY)</th>
            </tr>
            <tr className={styles.headerRow}>
              <th rowSpan={2}>Dept</th><th rowSpan={2}>Teacher Name</th><th rowSpan={2}>Room</th><th rowSpan={2}>Campus / NGC</th><th rowSpan={2}>Lunch Wave</th>
              {SLOTS.map(slot => <th key={slot.id} className={slot.day === "daily" ? styles.dailyHead : slot.day === "a" ? styles.aHead : styles.bHead}><strong>{slot.title}</strong><span>{slot.time}</span><small>{slot.detail}</small></th>)}
              <th rowSpan={2}>Scheduled Sections</th><th rowSpan={2}>Target Load (Roster)</th><th rowSpan={2}>Load Variance (0 = Full)</th>
            </tr>
            <tr className={styles.subHeader}>
              {SLOTS.map(slot => <th key={slot.id}>{slot.id === "advisory" ? "Class / Duty" : slot.day === "daily" ? "Daily Bookend" : slot.day === "a" ? "A-Day Block" : "B-Day Block"}</th>)}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(row => {
              const scheduled = loadCount(row);
              const variance = scheduled - row.targetLoad;
              return <tr key={row.id}>
                <td><input aria-label="Department" value={row.departments} onChange={event => updateRow(row.id, { departments: event.target.value })} placeholder="Dept" /></td>
                <td><input aria-label="Teacher name" value={row.teacher} onChange={event => updateRow(row.id, { teacher: event.target.value })} placeholder="Teacher name" /></td>
                <td><input aria-label="Room" value={row.room} onChange={event => updateRow(row.id, { room: event.target.value })} placeholder="Room" /></td>
                <td><select aria-label="Campus" value={row.campus} onChange={event => updateRow(row.id, { campus: event.target.value })}><option>WHS</option><option>NGC</option><option>Outback</option><option>CTE</option><option>WHS &amp; NGC</option></select></td>
                <td><input aria-label="Lunch wave" value={row.lunchWave} onChange={event => updateRow(row.id, { lunchWave: event.target.value })} placeholder="A1 / A2 / B1 / B2" /></td>
                {SLOTS.map(slot => {
                  const locked = lockedValue(row, slot.id);
                  const value = locked || row.cells[slot.id] || "";
                  return <td key={slot.id}
                    className={locked ? styles.lockedCell : slot.id === "advisory" ? styles.advisoryCell : ""}
                    onDragStart={event => {
                      if (!row.cells[slot.id]) { event.preventDefault(); return; }
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", row.id + "|" + slot.id);
                    }}
                    onDragOver={event => { if (!locked) event.preventDefault(); }}
                    onDrop={event => {
                      event.preventDefault();
                      const [sourceRow, sourceSlot] = event.dataTransfer.getData("text/plain").split("|");
                      if (sourceRow && sourceSlot) moveValue(
                        { rowId: sourceRow, slotId: sourceSlot },
                        { rowId: row.id, slotId: slot.id },
                        true
                      );
                    }}
                    title={locked ? "Locked constraint: " + value : "Type directly · drag this assignment to move it"}>
                    <input
                      className={styles.scheduleInput}
                      draggable={!locked && Boolean(row.cells[slot.id])}
                      data-grid-cell={row.id + "|" + slot.id}
                      aria-label={row.teacher + " " + slot.title + " assignment"}
                      value={value}
                      disabled={Boolean(locked)}
                      placeholder={locked ? "" : "＋"}
                      onFocus={event => { setSelected({ rowId: row.id, slotId: slot.id }); event.currentTarget.select(); }}
                      onChange={event => updateCell(row.id, slot.id, event.target.value)}
                      onKeyDown={event => handleCellKeyDown(event, visibleRows.findIndex(item => item.id === row.id), slot.id)}
                    />
                  </td>;
                })}
                <td className={styles.numberCell}>{scheduled}</td>
                <td><input className={styles.loadInput} aria-label="Target load" type="number" min="0" max="8" value={row.targetLoad} onChange={event => updateRow(row.id, { targetLoad: Math.max(0, Number(event.target.value) || 0) })} /></td>
                <td className={variance === 0 ? styles.balanced : variance > 0 ? styles.over : styles.under}>{variance > 0 ? "+" : ""}{variance}</td>
              </tr>;
            })}
            {!visibleRows.length && <tr><td colSpan={17} className={styles.emptyState}>No teachers listed. Add teachers on Teacher Course Assignments, then select “Refresh teacher assignments,” or add a row here.</td></tr>}
          </tbody>
        </table>
      </div>
      
      <footer>SPED TRACKER · MASTER GRID (WITH TEACHERS) · {year}</footer>
    </div>
  </main>;
}
