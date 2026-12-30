"use client";

import { useEffect, useRef, useState } from "react";

type Finding = { severity: string; title: string };
type Profile = { level: number; risk: number; techniques: string; enumeration: string; database?: string | null; table?: string | null; preview_rows?: number | null };
type Scan = { id: string; target: string; status: string; output: string; findings: Finding[]; vulnerable?: boolean; error?: string; exit_code?: number; profile?: Profile; preflight?: { http_status: number; latency_ms: number } };

export function SqlmapWorkspace() {
  const [target, setTarget] = useState("");
  const [timeout, setTimeoutValue] = useState(120);
  const [level, setLevel] = useState(1);
  const [risk, setRisk] = useState(1);
  const [techniques, setTechniques] = useState("BEUSTQ");
  const [enumeration, setEnumeration] = useState("detect");
  const [database, setDatabase] = useState("");
  const [table, setTable] = useState("");
  const [previewRows, setPreviewRows] = useState(20);
  const [authorized, setAuthorized] = useState(false);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setBusy(true); setError(""); setScan(null);
    try {
      const response = await fetch("/api/tools/sqlmap/scans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, timeout, level, risk, techniques, enumeration,
          database: database || null, table: table || null, preview_rows: previewRows, authorized }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not start SQLmap assessment.");
      const poll = async () => {
        try {
          const status = await fetch(`/api/tools/sqlmap/scans/${data.id}`, { cache: "no-store" });
          const result = await status.json();
          if (!status.ok) throw new Error(result.detail || "Could not read assessment status.");
          setScan(result);
          if (!["queued", "running"].includes(result.status)) {
            if (timer.current) clearInterval(timer.current);
            timer.current = null; setBusy(false);
          }
        } catch (e) {
          if (timer.current) clearInterval(timer.current);
          timer.current = null; setBusy(false);
          setError(e instanceof Error ? e.message : "Polling failed.");
        }
      };
      timer.current = setInterval(() => void poll(), 2500);
      await poll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Assessment failed.");
      setBusy(false);
    }
  };

  const download = (format: "txt" | "json") => {
    if (!scan) return;
    const body = format === "json" ? JSON.stringify(scan, null, 2) : [
      "CHEENU'S WORKSPACE — SQLMAP ASSESSMENT", `Target: ${scan.target}`, `Status: ${scan.status}`,
      `Potential injection detected: ${scan.vulnerable ? "Yes" : "No parsed confirmation"}`, "",
      "FINDINGS", ...(scan.findings ?? []).map(item => `[${item.severity.toUpperCase()}] ${item.title}`),
      "", "SCANNER OUTPUT", scan.output ?? "",
    ].join("\n");
    const blob = new Blob([body], { type: format === "json" ? "application/json" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `sqlmap-${scan.id}.${format}`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleTechnique = (value: string) => setTechniques(current =>
    current.includes(value) ? current.split("").filter(x => x !== value).join("") : current + value);

  return <div className="nikto-workspace sqlmap-workspace">
    <div className="nikto-intro"><span className="nikto-mark">SQL</span><div><h2>SQLmap Advanced Assessment</h2><p>Configurable injection testing and staged database enumeration.</p></div></div>
    <div className="nikto-warning">Authorized assessments only. Hosted mode accepts public targets only. Private IPs and internal hostnames require the separately deployed private agents, which are not yet available. No OS shell, file-system access or operating-system command features are enabled.</div>
    <section className="nikto-panel">
      <label htmlFor="sqlmap-target">Parameterized target URL</label>
      <input id="sqlmap-target" value={target} onChange={e => setTarget(e.target.value)} placeholder="https://your-authorized-target.example/item?id=1" autoComplete="url" />
      <p className="tool-muted">Current hosted runner supports parameterized HTTP(S) GET URLs. Cookies, custom headers and POST bodies are not yet supported.</p>
      <div className="nikto-controls">
        <label>Test level<select value={level} onChange={e => setLevel(Number(e.target.value))}>{[1,2,3,4,5].map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Risk<select value={risk} onChange={e => setRisk(Number(e.target.value))}>{[1,2,3].map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Maximum runtime<select value={timeout} onChange={e => setTimeoutValue(Number(e.target.value))}><option value={30}>30 seconds</option><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option></select></label>
      </div>
      <label>Injection techniques</label>
      <div className="nikto-controls">{[["B","Boolean"],["E","Error"],["U","UNION"],["S","Stacked"],["T","Time"],["Q","Inline"]].map(([key,name]) =>
        <label key={key}><input type="checkbox" checked={techniques.includes(key)} onChange={() => toggleTechnique(key)} /> {name}</label>)}</div>
      <label htmlFor="sqlmap-enumeration">Enumeration stage</label>
      <select id="sqlmap-enumeration" value={enumeration} onChange={e => setEnumeration(e.target.value)}>
        <option value="detect">Detection only</option><option value="dbs">List databases</option>
        <option value="tables">List tables</option><option value="columns">List columns</option>
        <option value="preview">Preview selected table records (max 50)</option>
      </select>
      {["tables","columns","preview"].includes(enumeration) && <><label htmlFor="sqlmap-database">Database name</label><input id="sqlmap-database" value={database} onChange={e => setDatabase(e.target.value)} placeholder="Database name returned by enumeration" /></>}
      {["columns","preview"].includes(enumeration) && <><label htmlFor="sqlmap-table">Table name</label><input id="sqlmap-table" value={table} onChange={e => setTable(e.target.value)} placeholder="Table name returned by enumeration" /></>}
      {enumeration === "preview" && <label>Maximum rows<select value={previewRows} onChange={e => setPreviewRows(Number(e.target.value))}>{[10,20,50].map(x => <option key={x} value={x}>{x}</option>)}</select></label>}
      <label><input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)} /> I have explicit permission to test this target and enumerate the selected database.</label>
      <div className="nikto-controls"><button className="tool-primary" disabled={busy || !target.trim() || !authorized || !techniques} onClick={() => void start()}>{busy ? "Assessing…" : "Start SQLmap assessment"}</button></div>
    </section>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {scan && <>
      <section className="nikto-panel">
        <div className="nikto-result-head"><h3>Assessment summary</h3><span className={scan.status === "completed" ? "tool-success" : scan.status === "failed" || scan.status === "timed_out" ? "tool-error" : "nikto-status"}>{scan.status}</span></div>
        <p className="nikto-target">{scan.target}</p>
        {scan.error && <p role="alert" className="tool-error">{scan.error}</p>}
        <div className="nikto-summary"><div><strong>{scan.findings?.length ?? 0}</strong><small>Observations</small></div><div><strong>{scan.vulnerable ? "Yes" : "Not confirmed"}</strong><small>SQL injection</small></div><div><strong>{scan.exit_code ?? "—"}</strong><small>Exit code</small></div></div>
        {scan.profile && <p className="tool-muted">Level {scan.profile.level} · Risk {scan.profile.risk} · Techniques {scan.profile.techniques} · Stage {scan.profile.enumeration}</p>}
        {scan.preflight && <p className="tool-muted">Preflight HTTP {scan.preflight.http_status} · {scan.preflight.latency_ms} ms</p>}
        <div className="nmap-downloads"><button className="tool-secondary" disabled={busy} onClick={() => download("txt")}>Export readable report</button><button className="tool-secondary" disabled={busy} onClick={() => download("json")}>Raw JSON</button></div>
      </section>
      <section className="nikto-panel"><h3>Findings</h3>{scan.findings?.length ? <div className="nikto-findings">{scan.findings.map((item,index) => <article key={index}><span className={`nikto-severity severity-${item.severity}`}>{item.severity}</span><p>{item.title}</p></article>)}</div> : <p className="tool-muted">No SQL injection confirmation was parsed. This is not proof that the application is free of SQL injection.</p>}</section>
      <section className="nikto-panel"><h3>SQLmap output</h3><pre className="tool-output nikto-raw">{scan.output || "Waiting for scanner output…"}</pre></section>
    </>}
  </div>;
}
