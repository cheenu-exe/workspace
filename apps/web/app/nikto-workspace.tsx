"use client";

import { useEffect, useRef, useState } from "react";

type Finding = { severity: string; title: string };
type Scan = { id: string; target: string; status: string; output: string; findings: Finding[]; error?: string; started_at?: string; exit_code?: number };

export function NiktoWorkspace() {
  const [target, setTarget] = useState("");
  const [timeout, setTimeoutValue] = useState(180);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    setBusy(true); setError(""); setScan(null);
    try {
      const response = await fetch("/api/tools/nikto/scans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, timeout }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not start Nikto scan.");
      const id = data.id;
      const poll = async () => {
        try {
          const status = await fetch(`/api/tools/nikto/scans/${id}`, { cache: "no-store" });
          const result = await status.json();
          if (!status.ok) throw new Error(result.detail || "Could not read scan status.");
          setScan(result);
          if (!["queued", "running"].includes(result.status)) {
            if (timer.current) clearInterval(timer.current);
            timer.current = null; setBusy(false);
          }
        } catch (e) {
          if (timer.current) clearInterval(timer.current);
          timer.current = null; setBusy(false); setError(e instanceof Error ? e.message : "Polling failed.");
        }
      };
      timer.current = setInterval(() => void poll(), 2500);
      await poll();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start scan."); setBusy(false); }
  };

  const download = async (format: "json" | "txt" | "html") => {
    if (!scan) return;
    const response = await fetch(`/api/tools/nikto/scans/${scan.id}/report?format=${format}`);
    if (!response.ok) { setError("Report download failed."); return; }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = `nikto-${scan.id}.${format === "txt" ? "txt" : format}`; document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <div className="nikto-workspace">
    <div className="nikto-intro"><span className="nikto-mark">N</span><div><h2>Nikto Web Server Scanner</h2><p>Run an authorized web-server assessment and review the observations.</p></div></div>
    <div className="nikto-warning">Only scan systems you own or have explicit permission to test. Hosted scans require an exact hostname in the server-side NIKTO_ALLOWED_HOSTS allowlist. The endpoint is not user-authenticated; do not allowlist domains you do not control. Private, local, reserved, and link-local IP destinations are blocked.</div>
    <section className="nikto-panel">
      <label htmlFor="nikto-target">Target URL</label>
      <input id="nikto-target" value={target} onChange={e => setTarget(e.target.value)} placeholder="https://your-allowlisted-host.example" autoComplete="url" />
      <div className="nikto-controls"><label>Maximum runtime<select value={timeout} onChange={e => setTimeoutValue(Number(e.target.value))}><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option></select></label><button className="tool-primary" disabled={busy || !target.trim()} onClick={() => void start()}>{busy ? "Scanning…" : "Start Nikto scan"}</button></div>
    </section>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {scan && <><section className="nikto-panel"><div className="nikto-result-head"><h3>Scan status</h3><span className={scan.status === "completed" ? "tool-success" : "nikto-status"}>{scan.status}</span></div><p className="nikto-target">{scan.target}</p>{scan.error && <p className="tool-error">{scan.error}</p>}<div className="nikto-summary"><div><strong>{scan.findings?.length ?? 0}</strong><small>Observations</small></div><div><strong>{scan.exit_code ?? "—"}</strong><small>Exit code</small></div></div><details className="nikto-download-menu"><summary className="tool-secondary">Download report <span aria-hidden="true">▾</span></summary><div className="nikto-download-options" role="group" aria-label="Report format"><button type="button" onClick={() => void download("json")}>JSON report <small>.json</small></button><button type="button" onClick={() => void download("txt")}>Raw output <small>.txt</small></button><button type="button" onClick={() => void download("html")}>HTML report <small>.html</small></button></div></details></section>
    <section className="nikto-panel"><h3>Findings</h3>{scan.findings?.length ? <div className="nikto-findings">{scan.findings.map((item, index) => <article key={index}><span className={`nikto-severity severity-${item.severity}`}>{item.severity}</span><p>{item.title}</p></article>)}</div> : <p className="tool-muted">No parsed observations yet. Check raw output for scanner details.</p>}</section>
    <section className="nikto-panel"><h3>Raw Nikto output</h3><pre className="tool-output nikto-raw">{scan.output || "Waiting for scanner output…"}</pre></section></>}
  </div>;
}
