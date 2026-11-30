"use client";
import { useEffect, useMemo, useState } from "react";
import CsvDataTools from "../components/CsvDataTools";

type CountRow = {
  id: string;
  department: string;
  course: string;
  request: string;
  inclusion: string;
  classSize: string;
  anticipated: string;
  blocksHave: string;
  notes: string;
};
const KEY = "spedtracker-class-count";
const blank = (): CountRow => ({
  id: "count-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
  department: "English", course: "", request: "", inclusion: "0",
  classSize: "28", anticipated: "0", blocksHave: "0", notes: ""
});
const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const fmt = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(1);
function calculate(r: CountRow) {
  const request = num(r.request), inclusion = num(r.inclusion);
  const total = request + inclusion, size = Math.max(1, num(r.classSize) || 28);
  const totalDiv = total / size;
  const blocksNeeded = Math.max(num(r.anticipated), Math.ceil(totalDiv));
  const blocksHave = num(r.blocksHave);
  const inclusionNeeded = Math.ceil(inclusion / 8);
  const blockDiff = blocksHave - blocksNeeded;
  const notes: string[] = [];
  if (num(r.anticipated) > Math.ceil(totalDiv) && total === 0) {
    notes.push(`Planning note: ${fmt(num(r.anticipated))} anticipated section(s) are reserved even though requests are still TBD.`);
  } else if (blockDiff < 0) {
    notes.push(`Shortfall: ${fmt(Math.abs(blockDiff))} more block(s) needed to meet the class-size target of ${fmt(size)}.`);
  } else if (blockDiff > 0) {
    notes.push(`${fmt(blockDiff)} block(s) above the minimum are available. At ${fmt(blocksNeeded)} section(s), the average is ${fmt(total / Math.max(1, blocksNeeded))} students; this leaves ${fmt(blocksNeeded * size - total)} seats under the target for new students.`);
  } else if (blocksNeeded > 0) {
    notes.push(`Blocks available match the calculated need. Average class size is ${fmt(total / blocksNeeded)}.`);
  }
  if (inclusionNeeded > 0) notes.push(`${fmt(inclusionNeeded)} inclusion section(s) are needed to keep inclusion enrollment at or below 8 per section.`);
  if (total > 0 && blocksHave > 0 && total / blocksHave > size) {
    notes.push(`Using all ${fmt(blocksHave)} available blocks still averages ${fmt(total / blocksHave)} students per class, above the target.`);
  }
  return { total, totalDiv, blocksNeeded, inclusionNeeded, blockDiff, generated: notes.join(" ") || "Enter request counts and blocks available to generate a planning note." };
}
export default function ClassCount() {
  const [rows, setRows] = useState<CountRow[]>([]);
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  useEffect(() => {
    try { setRows(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { setRows([]); }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) localStorage.setItem(KEY, JSON.stringify(rows)); }, [rows, ready]);
  const update = (id: string, key: keyof CountRow, value: string) =>
    setRows(current => current.map(row => row.id === id ? { ...row, [key]: value } : row));
  const shown = useMemo(() => rows.filter(r =>
    (r.department + " " + r.course).toLowerCase().includes(search.toLowerCase())
  ), [rows, search]);
  function importRows(records:Record<string,string>[],mode:"append"|"replace"){const imported=records.map(r=>({id:"count-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),department:r["Department"]||"English",course:r["Course"]||"",request:r["Request"]||"",inclusion:r["Inclusion"]||"0",classSize:r["Class Size"]||"28",anticipated:r["Anticipated Sections"]||"0",blocksHave:r["Blocks Have"]||"0",notes:r["Notes"]||""})).filter(r=>r.course.trim());setRows(current=>mode==="append"?[...current,...imported]:imported);}
  const csv = () => {
    const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
    const headings = ["Department","Course","Request","Inclusion","Total","Class Size","Total/Div.","Blocks Needed","Blocks Have","Inclusion Sections Needed (max 8)","Block Diff","Notes"];
    const lines = [headings.map(q).join(","), ...rows.map(r => {
      const c = calculate(r);
      return [r.department,r.course,r.request,r.inclusion,String(c.total),r.classSize,fmt(c.totalDiv),fmt(c.blocksNeeded),r.blocksHave,fmt(c.inclusionNeeded),fmt(c.blockDiff),[c.generated,r.notes].filter(Boolean).join(" ")].map(q).join(",");
    })];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = "class-count.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  return <main className="count-page">
    <header><div><small>MASTER SCHEDULING · ENROLLMENT &amp; SECTION PLANNING</small><h1>Class Count</h1><p>Compare student requests and inclusion counts with section capacity, block availability, and class-size targets.</p></div>
      <div className="actions"><button onClick={() => setRows(v => [...v, blank()])}>＋ Add Course</button><button className="alt" onClick={csv}>Export CSV</button><CsvDataTools filename="class-count" headers={["Department","Course","Request","Inclusion","Class Size","Anticipated Sections","Blocks Have","Notes"]} onImport={importRows}/></div>
    </header>
    <div className="rule">Calculations: Total = Request + Inclusion · Total/Div. = Total ÷ Class Size · Blocks Needed = rounded-up section count, unless Anticipated Sections is higher · Inclusion Sections Needed = Inclusion ÷ 8, rounded up.</div>
    <div className="tools"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search department or course…"/><span>{shown.length} of {rows.length} course counts</span></div>
    <div className="table-wrap"><table><thead>
      <tr><th></th><th colSpan={2}>COURSE / ENROLLMENT</th><th colSpan={4}>CLASS COUNT</th><th colSpan={5}>SECTION CAPACITY</th><th rowSpan={2}>Notes / Auto Suggestions</th><th rowSpan={2}></th></tr>
      <tr><th>Department</th><th>Course</th><th>Request</th><th>Inclusion</th><th>Total</th><th>Class Size</th><th>Total/Div.</th><th>Anticipated Sections</th><th>Blocks Needed</th><th>Blocks Have</th><th>Inclusion Sections Needed (max 8)</th><th>Block Diff</th></tr>
    </thead><tbody>
      {shown.map(r => { const c = calculate(r); return <tr key={r.id}>
        <td><select aria-label="Department" value={r.department} onChange={e => update(r.id,"department",e.target.value)}>{["English","Math","Science","Social Studies","World Languages","Fine Arts","CTE","PE / Athletics","Other"].map(d => <option key={d}>{d}</option>)}</select></td>
        <td><input aria-label="Course" value={r.course} onChange={e => update(r.id,"course",e.target.value)} placeholder="e.g. ELA 1"/></td>
        <td><input aria-label="Request" type="number" min="0" value={r.request} onChange={e => update(r.id,"request",e.target.value)} placeholder="TBD"/></td>
        <td><input aria-label="Inclusion" type="number" min="0" value={r.inclusion} onChange={e => update(r.id,"inclusion",e.target.value)}/></td>
        <td className="calc">{fmt(c.total)}</td>
        <td><input aria-label="Class Size" type="number" min="1" value={r.classSize} onChange={e => update(r.id,"classSize",e.target.value)}/></td>
        <td className="calc">{fmt(c.totalDiv)}</td>
        <td><input aria-label="Anticipated Sections" type="number" min="0" value={r.anticipated} onChange={e => update(r.id,"anticipated",e.target.value)}/></td>
        <td className="calc">{fmt(c.blocksNeeded)}</td>
        <td><input aria-label="Blocks Have" type="number" min="0" value={r.blocksHave} onChange={e => update(r.id,"blocksHave",e.target.value)}/></td>
        <td className="calc">{fmt(c.inclusionNeeded)}</td>
        <td className={c.blockDiff < 0 ? "negative" : c.blockDiff > 0 ? "positive" : "calc"}>{c.blockDiff > 0 ? "+" : ""}{fmt(c.blockDiff)}</td>
        <td className="notes"><strong>{c.generated}</strong>{r.notes && <p>{r.notes}</p>}<input aria-label="Additional notes" value={r.notes} onChange={e => update(r.id,"notes",e.target.value)} placeholder="Add manual note or context…"/></td>
        <td><button className="remove" onClick={() => setRows(v => v.filter(x => x.id !== r.id))}>Remove</button></td>
      </tr>; })}
      {!shown.length && <tr><td colSpan={14} className="empty">No class counts yet. Add a course to begin.</td></tr>}
    </tbody></table></div>
    <p className="hint">Notes are generated from the current counts and update automatically as values change. Additional notes remain editable. Data saves in this browser; export a CSV to share or archive the count.</p>
    <style jsx>{`
      .count-page{min-height:100vh;background:#302d38;color:#f5f1f8;padding:32px;overflow:hidden}
      header{display:flex;justify-content:space-between;align-items:end;gap:20px;margin-bottom:22px}
      small{color:#c4a8df;letter-spacing:.14em;font-weight:800}
      h1{font-size:2.4rem;margin:8px 0}p{color:#c9c1d0}
      .actions{display:flex;gap:8px;flex-wrap:wrap}
      button{background:#8064a8;color:white;border:1px solid #a98acb;border-radius:7px;padding:10px 14px;font-weight:700;cursor:pointer}
      button.alt,button.remove{background:transparent}
      .rule{padding:12px 15px;background:#3d3945;border:1px solid #665a76;border-radius:8px;margin-bottom:15px;color:#e3d8ed;font-size:.82rem}
      .tools{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;color:#c9c1d0;font-size:.8rem}
      .tools input{padding:11px;width:min(480px,100%);border-radius:7px;border:1px solid #81768e}
      .table-wrap{overflow:auto;border:1px solid #5a5263;border-radius:10px}
      table{border-collapse:collapse;width:100%;min-width:2300px}
      th{background:#494352;color:#eee;padding:11px;text-align:left;font-size:.7rem;white-space:normal;min-width:105px}
      thead tr:first-child th{text-align:center;background:#413b4a}
      td{padding:7px;border-top:1px solid #514a5b;vertical-align:top}
      td input,td select{width:100%;min-width:90px;padding:8px;border:1px solid #81768e;border-radius:5px;background:#fff;color:#292431;font:inherit;font-size:.78rem}
      td:nth-child(2) input{min-width:155px}
      .calc{font-weight:800;color:#f4e9ff;text-align:center;white-space:nowrap;padding-top:15px}
      .negative{font-weight:800;color:#ff9c9c;text-align:center;padding-top:15px}
      .positive{font-weight:800;color:#a6e4bd;text-align:center;padding-top:15px}
      .notes{min-width:360px;max-width:460px;font-size:.76rem;line-height:1.45;color:#eee}
      .notes strong{font-weight:500}.notes p{margin:7px 0;color:#c9c1d0}
      .notes input{margin-top:7px}
      .remove{font-size:.72rem}
      .empty{text-align:center;padding:28px;color:#c9c1d0}
      .hint{font-size:.78rem;margin-top:14px}
      @media(max-width:700px){.count-page{padding:18px}header{align-items:start;flex-direction:column}}
    `}</style>
  </main>;
}
