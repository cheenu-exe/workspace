"use client";

import { useEffect, useRef, useState } from "react";

type Finding = { severity: string; title: string };
type Scan = { id: string; target: string; status: string; output: string; findings: Finding[]; vulnerable?: boolean; error?: string; exit_code?: number; profile?: string };

export function SqlmapWorkspace() {
  const [target, setTarget] = useState("");
  const [timeout, setTimeoutValue] = useState(120);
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
        body: JSON.stringify({ target, timeout }),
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
      "CHEENU'S WORKSPACE — SQLMAP ASSESSMENT",
      `Target: ${scan.target}`,
      `Status: ${scan.status}`,
      `Potential injection detected: ${scan.vulnerable ? "Yes" : "No parsed confirmation"}`,
      "",
      "FINDINGS",
      ...(scan.findings ?? []).map(item => `[${item.severity.toUpperCase()}] ${item.title}`),
      "",
      "SCANNER OUTPUT",
      scan.output ?? "",
    ].join("\\n");
    const blob = new Blob([body], { type: format === "json" ? "application/json" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `sqlmap-${scan.id}.${format}`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <div className="nikto-workspace sqlmap-workspace">
    <div className="nikto-intro"><span className="nikto-mark">SQL</span><div><h2>SQLmap Injection Assessment</h2><p>Check a specific GET parameter for common SQL injection behaviours.</p></div></div>
    <div className="nikto-warning">Authorized testing only. Use a staging application or a target you own. This runner tests parameterized GET URLs only, with risk 1, level 1 and one thread. It does not perform database dumping, file access, OS commands, authentication bypass workflows or data extraction.</div>
    <section className="nikto-panel">
      <label htmlFor="sqlmap-target">Parameterized target URL</label>
      <input id="sqlmap-target" value={target} onChange={e => setTarget(e.target.value)} placeholder="https://your-lab.example/item?id=1" autoComplete="url" />
      <p className="tool-muted">A query parameter such as ?id=1 is required. POST bodies, cookies and authenticated sessions are not supported.</p>
      <div className="nikto-controls"><label>Maximum runtime<select value={timeout} onChange={e => setTimeoutValue(Number(e.target.value))}><option value={30}>30 seconds</option><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option></select></label><button className="tool-primary" disabled={busy || !target.trim()} onClick={() => void start()}>{busy ? "Assessing…" : "Start SQLmap assessment"}</button></div>
    </section>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {scan && <>
      <section className="nikto-panel">
        <div className="nikto-result-head"><h3>Assessment summary</h3><span className={scan.status === "completed" ? "tool-success" : scan.status === "failed" || scan.status === "timed_out" ? "tool-error" : "nikto-status"}>{scan.status}</span></div>
        <p className="nikto-target">{scan.target}</p>
        {scan.error && <p role="alert" className="tool-error">{scan.error}</p>}
        <div className="nikto-summary"><div><strong>{scan.findings?.length ?? 0}</strong><small>Observations</small></div><div><strong>{scan.vulnerable ? "Yes" : "Not confirmed"}</strong><small>SQL injection</small></div><div><strong>{scan.exit_code ?? "—"}</strong><small>Exit code</small></div></div>
        <p className="tool-muted">{scan.profile}</p>
        <div className="nmap-downloads"><button className="tool-secondary" disabled={scan.status === "queued" || scan.status === "running"} onClick={() => download("txt")}>Export readable report</button><button className="tool-secondary" disabled={scan.status === "queued" || scan.status === "running"} onClick={() => download("json")}>Raw JSON</button></div>
      </section>
      <section className="nikto-panel"><h3>Findings</h3>{scan.findings?.length ? <div className="nikto-findings">{scan.findings.map((item,index) => <article key={index}><span className={`nikto-severity severity-${item.severity}`}>{item.severity}</span><p>{item.title}</p></article>)}</div> : <p className="tool-muted">No SQL injection confirmation was parsed. This is not proof that the application is free of SQL injection; inspect the scanner output and test coverage.</p>}</section>
      <section className="nikto-panel"><h3>SQLmap output</h3><pre className="tool-output nikto-raw">{scan.output || "Waiting for scanner output…"}</pre></section>
    </>}
  </div>;
}
