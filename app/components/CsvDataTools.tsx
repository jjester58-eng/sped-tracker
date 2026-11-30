"use client";

import { useRef, useState, type CSSProperties } from "react";

type CsvRecord = Record<string, string>;
type Props = {
  filename: string;
  headers: string[];
  onImport: (rows: CsvRecord[], mode: "append" | "replace") => void;
  className?: string;
  style?: CSSProperties;
};

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); if (row.some(value => value.trim())) rows.push(row);
      row = []; cell = "";
    } else cell += char;
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

function csvCell(value: string) {
  return '"' + value.replace(/"/g, '""') + '"';
}

export default function CsvDataTools({ filename, headers, onImport, className, style }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<CsvRecord[] | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [message, setMessage] = useState("");

  function downloadTemplate() {
    const blob = new Blob([headers.map(csvCell).join(",") + "\r\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = filename + "-template.csv"; anchor.click();
    URL.revokeObjectURL(url);
  }

  async function readFile(file?: File) {
    if (!file) return;
    setMessage("");
    try {
      const matrix = parseCsv(await file.text());
      if (matrix.length < 2) throw new Error("The CSV needs a header row and at least one data row.");
      const incomingHeaders = matrix[0].map(value => value.replace(/^\uFEFF/, "").trim());
      const normalized = new Map(incomingHeaders.map((value, index) => [value.toLowerCase(), index]));
      const matched = headers.filter(header => normalized.has(header.toLowerCase()));
      if (!matched.length) throw new Error("No matching column headers were found. Download this page's template and use its column names.");
      const records = matrix.slice(1).map(values => {
        const record: CsvRecord = {};
        headers.forEach(header => {
          const index = normalized.get(header.toLowerCase());
          if (index !== undefined) record[header] = (values[index] ?? "").trim();
        });
        return record;
      }).filter(record => Object.values(record).some(value => value.trim()));
      if (!records.length) throw new Error("No non-empty data rows were found.");
      setPending(records);
      setMessage("Review the import, then choose Import CSV to apply it.");
    } catch (error) {
      setPending(null);
      setMessage(error instanceof Error ? error.message : "Unable to read this CSV file.");
    }
  }

  return <div className={className} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", ...style }}>
    <button type="button" onClick={downloadTemplate}>Download CSV Template</button>
    <button type="button" onClick={() => inputRef.current?.click()}>Upload CSV</button>
    <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={event => { void readFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
    {pending && <div style={{ flexBasis: "100%", display: "grid", gap: 8, padding: 10, border: "1px solid #9b8caf", borderRadius: 8, background: "rgba(255,255,255,.06)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong>{pending.length} rows ready</strong>
        <select aria-label="Import behavior" value={mode} onChange={event => setMode(event.target.value as "append" | "replace")}>
          <option value="append">Append to existing</option>
          <option value="replace">Replace existing</option>
        </select>
        <button type="button" onClick={() => { onImport(pending, mode); setPending(null); setMessage("CSV import applied."); }}>Import CSV</button>
        <button type="button" onClick={() => { setPending(null); setMessage("Import cancelled."); }}>Cancel</button>
      </div>
      <span style={{ fontSize: 12 }}>Preview · first {Math.min(3, pending.length)} rows</span>
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", fontSize: 12, minWidth: 480 }}>
        <thead><tr>{headers.slice(0, 5).map(header => <th key={header} style={{ textAlign: "left", padding: 5, borderBottom: "1px solid #9b8caf" }}>{header}</th>)}</tr></thead>
        <tbody>{pending.slice(0, 3).map((record, index) => <tr key={index}>{headers.slice(0, 5).map(header => <td key={header} style={{ padding: 5, borderBottom: "1px solid rgba(155,140,175,.35)" }}>{record[header] || "—"}</td>)}</tr>)}</tbody>
      </table></div>
    </div>}
    {message && <span role="status" style={{ fontSize: 12, flexBasis: "100%" }}>{message}</span>}
  </div>;
}
