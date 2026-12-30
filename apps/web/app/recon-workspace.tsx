"use client";

import { useEffect, useRef, useState } from "react";

type Scan = { id: string; mode: string; target: string; status: string; result?: Record<string, unknown>; error?: string };

const descriptions: Record<string, string> = {
  dns: "DNS records: A, AAAA, MX, NS, TXT, SOA, CNAME and SRV.",
  httpx: "HTTP reachability, status, title, redirects, headers and server metadata.",
  whatweb: "Web technology fingerprinting from response headers and page signatures.",
  katana: "Same-origin URL crawler with configurable depth and URL limits.",
};

export function ReconWorkspace({ mode }: { mode: "dns" | "httpx" | "whatweb" | "katana" }) {
  const [target, setTarget] = useState("");
  const [depth, setDepth] = useState(2);
  const [maxUrls, setMaxUrls] = useState(40);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    setBusy(true); setError(""); setScan(null);
    try {
      const response = await fetch("/api/tools/recon/scans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, mode, depth, max_urls: maxUrls, timeout: 30 }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not start scan.");
      const poll = async () => {
        try {
          const status = await fetch(`/api/tools/recon/scans/${data.id}`, { cache: "no-store" });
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
      timer.current = setInterval(() => void poll(), 2000);
      await poll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed.");
      setBusy(false);
    }
  };

  const download = () => {
    if (!scan?.result) return;
    const blob = new Blob([JSON.stringify(scan.result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `${mode}-${scan.id}.json`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <div className="recon-workspace">
    <div className="nikto-warning">Authorized targets only. Private, localhost, reserved and metadata destinations are blocked. Scans are rate-limited; Katana stays on the target's origin and is capped by depth and URL count.</div>
    <section className="nikto-panel">
      <p className="tool-muted">{descriptions[mode]}</p>
      <label htmlFor={`recon-target-${mode}`}>{mode === "dns" ? "Hostname" : "Target URL"}</label>
      <input id={`recon-target-${mode}`} value={target} onChange={e => setTarget(e.target.value)} placeholder={mode === "dns" ? "example.com" : "https://example.com"} autoComplete="off" />
      {mode === "katana" && <div className="nikto-controls">
        <label>Crawl depth<select value={depth} onChange={e => setDepth(Number(e.target.value))}>{[1,2,3,4].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <label>Maximum URLs<select value={maxUrls} onChange={e => setMaxUrls(Number(e.target.value))}>{[10,20,40,60,100].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      </div>}
      <button className="tool-primary" disabled={busy || !target.trim()} onClick={() => void start()}>{busy ? "Running…" : `Run ${mode.toUpperCase()}`}</button>
    </section>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {scan && <section className="nikto-panel">
      <div className="nikto-result-head"><h3>Scan result</h3><span className={scan.status === "completed" ? "tool-success" : "nikto-status"}>{scan.status}</span></div>
      {scan.error && <p role="alert" className="tool-error">{scan.error}</p>}
      {scan.result && <><pre className="tool-output recon-output">{JSON.stringify(scan.result, null, 2)}</pre><button className="tool-secondary" onClick={download}>Download JSON</button></>}
    </section>}
  </div>;
}
