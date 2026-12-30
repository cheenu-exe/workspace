"use client";

import { useEffect, useRef, useState } from "react";

type Finding = { severity: string; name: string; template_id: string; matched_at: string; description: string };
type Scan = { id: string; target: string; status: string; findings: Finding[]; finding_count: number; output: string; error?: string; exit_code?: number };

async function readApiJson<T>(response: Response, action: string): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  let data: unknown;
  try {
    data = body ? JSON.parse(body) : {};
  } catch {
    const preview = body.replace(/\\s+/g, " ").slice(0, 180);
    const kind = contentType.includes("text/html") || /^\\s*<!doctype html|^\\s*<html/i.test(body)
      ? "HTML page"
      : contentType || "unknown content type";
    throw new Error(`${action}: server returned ${kind} instead of JSON (HTTP ${response.status}). Check the API route and deployment. ${preview}`);
  }

  if (!response.ok) {
    const detail = data && typeof data === "object" && "detail" in data
      ? String((data as { detail?: unknown }).detail ?? "")
      : "";
    throw new Error(detail || `${action} failed (HTTP ${response.status}).`);
  }
  return data as T;
}

export function NucleiWorkspace() {
  const [target, setTarget] = useState("");
  const [timeout, setTimeoutValue] = useState(180);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    if (timer.current) clearInterval(timer.current);
    setBusy(true); setError(""); setScan(null);
    try {
      const response = await fetch("/api/tools/nuclei/scans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, timeout }) });
      const data = await readApiJson<{ id: string }>(response, "Could not start Nuclei scan");
      const poll = async () => {
        try {
          const status = await fetch(`/api/tools/nuclei/scans/${data.id}`, { cache: "no-store" });
          const result = await readApiJson<Scan>(status, "Could not read Nuclei scan status");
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
      setError(e instanceof Error ? e.message : "Could not start scan.");
      setBusy(false);
    }
  };

  const download = async (format: "json" | "txt") => {
    if (!scan) return;
    try {
      const response = await fetch(`/api/tools/nuclei/scans/${scan.id}/report?format=${format}`);
      if (!response.ok) {
        await readApiJson<never>(response, "Nuclei report download failed");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url; link.download = `nuclei-${scan.id}.${format}`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report download failed.");
    }
  };

  return <div className="nuclei-workspace">
    <div className="nikto-warning">Authorized targets only. Hosted scans use the same blocklist-based target validation as Nikto: built-in blocked hostnames, optional NUCLEI_BLOCKED_HOSTS entries, and private, local, reserved, or link-local IP protection. Only scan systems you own or have explicit permission to test. This endpoint is not user-authenticated. Scans use selected non-fuzzing templates, disable Interactsh, and apply low request concurrency.</div>
    <section className="nikto-panel">
      <label htmlFor="nuclei-target">Target URL</label>
      <input id="nuclei-target" value={target} onChange={e => setTarget(e.target.value)} placeholder="https://your-target.example" autoComplete="url" />
      <div className="nikto-controls">
        <label>Maximum runtime<select value={timeout} onChange={e => setTimeoutValue(Number(e.target.value))}><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option></select></label>
        <button className="tool-primary" disabled={busy || !target.trim()} onClick={() => void start()}>{busy ? "Scanning…" : "Start Nuclei scan"}</button>
      </div>
    </section>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {scan && <>
      <section className="nikto-panel">
        <div className="nikto-result-head"><h3>Scan summary</h3><span className={scan.status === "completed" ? "tool-success" : "nikto-status"}>{scan.status}</span></div>
        <p className="nikto-target">{scan.target}</p>
        {scan.error && <p role="alert" className="tool-error">{scan.error}</p>}
        <div className="nikto-summary"><div><strong>{scan.finding_count ?? 0}</strong><small>Findings</small></div><div><strong>{scan.exit_code ?? "—"}</strong><small>Exit code</small></div></div>
        <div className="nmap-downloads"><button className="tool-secondary" disabled={scan.status !== "completed"} onClick={() => void download("json")}>Download JSON</button><button className="tool-secondary" disabled={scan.status !== "completed"} onClick={() => void download("txt")}>Raw JSONL</button></div>
      </section>
      <section className="nikto-panel"><h3>Findings</h3>{scan.findings?.length ? <div className="nikto-findings">{scan.findings.map((item, index) => <article key={`${item.template_id}-${index}`}><span className={`nikto-severity severity-${item.severity}`}>{item.severity}</span><div><p>{item.name}</p><p className="tool-muted">{item.template_id} · {item.matched_at}</p>{item.description && <p className="tool-muted">{item.description}</p>}</div></article>)}</div> : <p className="tool-muted">No findings were returned. This is not proof that the target is vulnerability-free.</p>}</section>
      <section className="nikto-panel"><h3>Scanner output</h3><pre className="tool-output nikto-raw">{scan.output || "No raw output."}</pre></section>
    </>}
  </div>;
}
