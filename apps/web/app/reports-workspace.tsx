"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildNiktoFixture, parseNiktoReport, type NiktoReport } from "@/lib/nikto-reports";

const STORAGE_KEY = "workspace-nikto-reports-v1";
const MAX_FILE_BYTES = 2_000_000;

function loadReports(): NiktoReport[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is NiktoReport =>
      !!item && typeof item === "object" && typeof (item as NiktoReport).id === "string" &&
      typeof (item as NiktoReport).raw === "string" && typeof (item as NiktoReport).name === "string" && typeof (item as NiktoReport).target === "string" &&
      typeof (item as NiktoReport).importedAt === "string" && Array.isArray((item as NiktoReport).findings) &&
      (item as NiktoReport).findings.every(f => f && typeof f.id === "string" && typeof f.title === "string" && ["high", "medium", "info"].includes(f.severity)) &&
      ((item as NiktoReport).source === "imported" || (item as NiktoReport).source === "fixture")
    ) : [];
  } catch { return []; }
}

function downloadReport(name: string, contents: string, mime: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportsWorkspace() {
  const [reports, setReports] = useState<NiktoReport[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const [layout, setLayout] = useState<"split" | "stacked">("split");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = loadReports();
    setReports(saved); setSelectedId(saved[0]?.id ?? ""); setLoaded(true);
  }, []);

  const persist = (next: NiktoReport[]) => {
    setReports(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
    catch { setError("Could not save this report. Browser storage may be full or disabled."); }
  };

  const selected = reports.find(report => report.id === selectedId) ?? null;
  const visibleFindings = useMemo(() => selected?.findings.filter(item =>
    (severity === "all" || item.severity === severity) &&
    item.title.toLowerCase().includes(query.toLowerCase())
  ) ?? [], [selected, severity, query]);

  const importFile = async (file?: File) => {
    if (!file) return;
    setError("");
    if (file.size > MAX_FILE_BYTES) { setError("Report exceeds the 2 MB import limit."); return; }
    if (!/\.(json|txt)$/i.test(file.name)) { setError("Choose a .json or .txt Nikto report."); return; }
    setLoading(true);
    try {
      const parsed = parseNiktoReport(await file.text(), file.name);
      const report: NiktoReport = { ...parsed, id: crypto.randomUUID(), importedAt: new Date().toISOString(), source: parsed.raw.includes("TEST FIXTURE ONLY") ? "fixture" : "imported" };
      persist([report, ...reports]); setSelectedId(report.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not import report."); }
    finally { setLoading(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const addFixture = () => {
    const fixture = buildNiktoFixture();
    const report: NiktoReport = { ...fixture, id: crypto.randomUUID(), importedAt: new Date().toISOString() };
    persist([report, ...reports]); setSelectedId(report.id);
  };

  const exportJson = () => {
    if (!selected) return;
    downloadReport(`nikto-report-${selected.id}.json`, JSON.stringify({
      target: selected.target, name: selected.name, importedAt: selected.importedAt,
      source: selected.source, findings: selected.findings, raw: selected.raw,
    }, null, 2), "application/json");
  };

  const exportTxt = () => { if (selected) downloadReport(`nikto-report-${selected.id}.txt`, selected.raw, "text/plain;charset=utf-8"); };

  const removeReport = () => {
    if (!selected || !window.confirm("Remove this report from local storage?")) return;
    const next = reports.filter(report => report.id !== selected.id);
    persist(next); setSelectedId(next[0]?.id ?? "");
  };

  if (!loaded) return <section className="tool-workspace"><p role="status">Loading saved reports…</p></section>;

  return <section className="tool-workspace reports-workspace">
    <div className="tool-heading"><div><h1>Report workbench</h1><p>Import and inspect Nikto output. Reports remain in this browser.</p></div><div className="report-toolbar"><button className="tool-secondary" type="button" onClick={addFixture}>Load parser fixture</button><button className="tool-primary" type="button" onClick={() => fileRef.current?.click()} disabled={loading}>{loading ? "Importing…" : "Import report"}</button><input ref={fileRef} hidden type="file" accept=".json,.txt,application/json,text/plain" onChange={event => void importFile(event.target.files?.[0])}/></div></div>
    <div className="report-notice">Imported content is user-supplied and unverified. The built-in fixture is synthetic. Severity labels are display hints, not official CVSS ratings. Avoid storing sensitive reports on shared computers.</div>
    {error && <p role="alert" className="tool-error">{error}</p>}
    <div className="report-layout-toolbar"><div><strong>Reports</strong><span>{reports.length} stored</span></div><div className="panel-layout" aria-label="Report panel layout"><button type="button" aria-pressed={layout === "split"} onClick={() => setLayout("split")}>Side by side</button><button type="button" aria-pressed={layout === "stacked"} onClick={() => setLayout("stacked")}>Stacked</button></div></div>
    {reports.length === 0 ? <div className="tool-empty report-empty"><strong>No reports imported</strong><p>Import a Nikto JSON or TXT report to inspect its findings.</p><button className="tool-secondary" onClick={addFixture}>Open labelled parser fixture</button></div> : <div className={`report-workbench ${layout === "stacked" ? "is-stacked" : ""}`}>
      <aside className="report-list-panel"><div className="report-panel-header">Saved reports</div><div className="report-list">{reports.map(report => <button type="button" key={report.id} className={`report-list-item ${selectedId === report.id ? "is-active" : ""}`} onClick={() => {setSelectedId(report.id);setQuery("");setSeverity("all");}}><strong>{report.name}</strong><span>{report.target}</span><small>{report.source === "fixture" ? "TEST FIXTURE" : "IMPORTED"} · {new Date(report.importedAt).toLocaleDateString()}</small></button>)}</div></aside>
      <section className="report-findings-panel"><div className="report-panel-header">Findings <span>{visibleFindings.length} shown / {selected?.findings.length ?? 0}</span></div><div className="report-filter-row"><input aria-label="Search findings" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search findings…"/><select aria-label="Filter severity" value={severity} onChange={event => setSeverity(event.target.value)}><option value="all">All severity</option><option value="high">High</option><option value="medium">Medium</option><option value="info">Info</option></select></div>{selected?.source === "fixture" && <div className="fixture-banner">Synthetic fixture · not a real scan report</div>}<div className="report-findings">{visibleFindings.length ? visibleFindings.map(item => <article key={item.id}><span className={`report-severity report-severity-${item.severity}`}>{item.severity}</span><p>{item.title}</p></article>) : <div className="report-empty-state">{selected?.findings.length ? "No findings match the current filters." : "No parsed findings in this report."}</div>}</div><div className="report-panel-actions"><button className="tool-secondary" onClick={exportJson} disabled={!selected}>Export JSON</button><button className="tool-secondary" onClick={exportTxt} disabled={!selected}>Export TXT</button><button className="tool-secondary" onClick={removeReport} disabled={!selected}>Remove report</button></div></section>
      <section className="report-raw-panel"><div className="report-panel-header">Raw report output</div><pre className="tool-output report-raw">{selected?.raw ?? "Select a report to view its original content."}</pre></section>
    </div>}
  </section>;
}
