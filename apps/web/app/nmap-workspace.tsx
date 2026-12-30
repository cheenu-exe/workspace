"use client";

import { useEffect, useRef, useState } from "react";

type Port = { port: number; protocol: string; service: string; product: string; version: string };
type Host = { address: string; ports: Port[] };
type Scan = { id: string; target: string; profile: string; status: string; hosts: Host[]; open_ports: number; error?: string; exit_code?: number; output?: string };

export function NmapWorkspace() {
  const [target, setTarget] = useState("");
  const [profile, setProfile] = useState("quick");
  const [timeout, setTimeoutValue] = useState(180);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    setBusy(true); setError(""); setScan(null);
    try {
      const response = await fetch("/api/tools/nmap/scans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, profile, timeout }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not start Nmap scan.");
      const poll = async () => {
        try {
          const status = await fetch(`/api/tools/nmap/scans/${data.id}`, { cache: "no-store" });
          const result = await status.json();
          if (!status.ok) throw new Error(result.detail || "Could not read scan status.");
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

  const download = async (format: "json" | "xml") => {
    if (!scan) return;
    try {
      const response = await fetch(`/api/tools/nmap/scans/${scan.id}/report?format=${format}`);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.detail || `Report download failed (HTTP ${response.status}).`);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url; link.download = `nmap-${scan.id}.${format}`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report download failed.");
    }
  };

  return <div className="nmap-workspace">
    <div className="nikto-warning">Only scan systems you own or have explicit permission to test. This hosted runner blocks private, local, and reserved destinations. It scans one public host at a time; CIDR ranges and NSE scripts are disabled.</div>
    <section className="nikto-panel">
      <label htmlFor="nmap-target">Target hostname or IP</label>
      <input id="nmap-target" value={target} onChange={event => setTarget(event.target.value)} placeholder="example.com or 203.0.113.10" autoComplete="off" />
      <div className="nikto-controls">
        <label>Scan profile<select value={profile} onChange={event => setProfile(event.target.value)}><option value="quick">Quick · common ports</option><option value="standard">Standard · ports 1–1000</option><option value="service">Service detection · light</option><option value="full">Full TCP · all ports</option></select></label>
        <label>Maximum runtime<select value={timeout} onChange={event => setTimeoutValue(Number(event.target.value))}><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option></select></label>
        <button className="tool-primary" disabled={busy || !target.trim()} onClick={() => void start()}>{busy ? "Scanning…" : "Start Nmap scan"}</button>
      </div>
    </section>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {scan && <>
      <section className="nikto-panel">
        <div className="nikto-result-head"><h3>Scan status</h3><span className={scan.status === "completed" ? "tool-success" : "nikto-status"}>{scan.status}</span></div>
        <p className="nikto-target">{scan.target} · {scan.profile}</p>
        {scan.error && <p role="alert" className="tool-error">{scan.error}</p>}
        <div className="nikto-summary"><div><strong>{scan.hosts?.length ?? 0}</strong><small>Hosts</small></div><div><strong>{scan.open_ports ?? 0}</strong><small>Open ports</small></div><div><strong>{scan.exit_code ?? "—"}</strong><small>Exit code</small></div></div>
        <div className="nmap-downloads"><button className="tool-secondary" disabled={scan.status !== "completed"} onClick={() => void download("json")}>Download JSON</button><button className="tool-secondary" disabled={scan.status !== "completed"} onClick={() => void download("xml")}>Download XML</button></div>
      </section>
      <section className="nikto-panel"><h3>Open ports and services</h3>
        {scan.hosts?.length ? scan.hosts.map(host => <div className="nmap-host" key={host.address}><strong>{host.address}</strong>{host.ports.length ? <div className="nmap-port-list">{host.ports.map(port => <article key={`${port.protocol}-${port.port}`}><strong>{port.port}/{port.protocol}</strong><span>{port.service}</span><small>{[port.product, port.version].filter(Boolean).join(" ")}</small></article>)}</div> : <p className="tool-muted">No open ports reported.</p>}</div>) : <p className="tool-muted">No host results available yet.</p>}
      </section>
      {scan.output && <section className="nikto-panel"><h3>Scanner diagnostics</h3><pre className="tool-output nikto-raw">{scan.output}</pre></section>}
    </>}
  </div>;
}
