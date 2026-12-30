"use client";

import { useEffect, useRef, useState } from "react";

type Scan = { id: string; mode: string; target: string; status: string; result?: Record<string, unknown>; error?: string };
type DnsRecord = { name?: string; data?: string; ttl?: number };

const descriptions: Record<string, string> = {
  dns: "DNS records: A, AAAA, MX, NS, TXT, SOA, CNAME and SRV.",
  httpx: "HTTP reachability, status, title, headers and server metadata.",
  whatweb: "Web technology fingerprinting from response headers and page signatures.",
  katana: "Same-origin URL crawler with configurable depth and URL limits.",
};

function Detail({ label, value }: { label: string; value: unknown }) {
  const display = value === null || value === undefined || value === "" ? "Not detected" : String(value);
  return <div className="recon-detail"><span>{label}</span><strong>{display}</strong></div>;
}

function ReconResults({ mode, result }: { mode: string; result: Record<string, unknown> }) {
  if (mode === "dns") {
    const records = (result.records ?? {}) as Record<string, (string | DnsRecord)[]>;
    return <div className="recon-report">
      <div className="recon-report-summary"><span>DNS lookup</span><strong>{String(result.hostname ?? "—")}</strong></div>
      <div className="recon-dns-grid">{Object.entries(records).map(([type, values]) =>
        <section className="recon-record-group" key={type}><h4>{type}<span>{values.length}</span></h4>
          {values.length ? <div className="recon-record-values">{values.map((value, index) => {
            const data = typeof value === "string" ? value : value.data ?? "—";
            const name = typeof value === "string" ? "" : value.name ?? "";
            const ttl = typeof value === "string" ? undefined : value.ttl;
            return <div className="recon-record" key={index}><strong>{data}</strong>{name && <small>{name}</small>}{ttl !== undefined && <small>TTL {ttl}s</small>}</div>;
          })}</div> : <p className="tool-muted">No records returned.</p>}
        </section>)}</div>
    </div>;
  }
  if (mode === "httpx") return <div className="recon-report">
    <div className="recon-report-summary"><span>HTTP response</span><strong className={Number(result.status) >= 400 ? "tool-error" : "tool-success"}>{String(result.status ?? "—")}</strong></div>
    <div className="recon-details-grid"><Detail label="URL" value={result.url}/><Detail label="Page title" value={result.title}/><Detail label="Content type" value={result.content_type}/><Detail label="Server" value={result.server}/></div>
    <h4>Response headers</h4><div className="recon-header-list">{Object.entries((result.headers ?? {}) as Record<string, unknown>).map(([key,value]) => <div key={key}><span>{key}</span><strong>{String(value)}</strong></div>)}</div>
  </div>;
  if (mode === "whatweb") {
    const technologies = Array.isArray(result.technologies) ? result.technologies : [];
    return <div className="recon-report">
      <div className="recon-report-summary"><span>Fingerprint target</span><strong>{String(result.url ?? "—")}</strong></div>
      <div className="recon-details-grid"><Detail label="HTTP status" value={result.status}/><Detail label="Page title" value={result.title}/><Detail label="Web server" value={result.server}/></div>
      <h4>Detected technologies</h4>{technologies.length ? <div className="recon-tech-list">{technologies.map((item,index) => <span key={index}>{String(item)}</span>)}</div> : <p className="tool-muted">No technology signatures detected by the current fingerprint rules.</p>}
      <p className="tool-muted">Fingerprinting is signature-based and may miss technologies or produce false positives.</p>
    </div>;
  }
  const pages = Array.isArray(result.pages) ? result.pages as Record<string, unknown>[] : [];
  return <div className="recon-report">
    <div className="recon-report-summary"><span>Crawl complete</span><strong>{String(result.pages_crawled ?? pages.length)} URLs discovered</strong></div>
    {pages.length ? <div className="recon-crawl-list">{pages.map((page,index) => <article key={String(page.url ?? index)}>
      <div className="recon-crawl-index">{String(index + 1).padStart(2,"0")}</div><div className="recon-crawl-content"><strong>{String(page.url ?? "Unknown URL")}</strong><span>{String(page.title || "No page title")}</span><small>{String(page.content_type || "Unknown content type")}</small></div><span className={Number(page.status) >= 400 ? "tool-error" : "tool-success"}>{String(page.status ?? "—")}</span>
      {Array.isArray(page.technologies) && page.technologies.length > 0 && <div className="recon-crawl-tech">{page.technologies.map((tech,index) => <small key={index}>{String(tech)}</small>)}</div>}
    </article>)}</div> : <p className="tool-muted">No pages were discovered.</p>}
  </div>;
}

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
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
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

  const download = (format: "txt" | "json") => {
    if (!scan?.result) return;
    const body = format === "json" ? JSON.stringify(scan.result, null, 2) : [
      `CHEENU'S WORKSPACE — ${mode.toUpperCase()} REPORT`,
      `Target: ${scan.target}`,
      `Status: ${scan.status}`,
      `Generated: ${new Date().toLocaleString()}`,
      "",
      JSON.stringify(scan.result, null, 2),
    ].join("\\n");
    const blob = new Blob([body], { type: format === "json" ? "application/json" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `${mode}-${scan.id}.${format}`;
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
      <div className="nikto-result-head"><h3>Scan report</h3><span className={scan.status === "completed" ? "tool-success" : scan.status === "failed" ? "tool-error" : "nikto-status"}>{scan.status}</span></div>
      <p className="nikto-target">{scan.target}</p>
      {scan.error && <p role="alert" className="tool-error">{scan.error}</p>}
      {scan.result && <><ReconResults mode={mode} result={scan.result}/><div className="nmap-downloads"><button className="tool-secondary" onClick={() => download("txt")}>Export readable report</button><button className="tool-secondary" onClick={() => download("json")}>Raw JSON</button></div></>}
    </section>}
  </div>;
}
