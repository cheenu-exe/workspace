"use client";

import { useEffect, useState } from "react";
import { categories, operations, runUtility, validateTool, validateResult, loadList, INPUT_LIMIT, MAX_TOOLS, MAX_RESULTS, type Category, type Tool, type Result } from "@/lib/toolkit";
import { curatedTools, mergeCatalog } from "@/lib/tool-catalog";
import { NiktoWorkspace } from "./nikto-workspace";\nimport { NucleiWorkspace } from "./nuclei-workspace";
import { NmapWorkspace } from "./nmap-workspace";
import { ReconWorkspace } from "./recon-workspace";
import { SqlmapWorkspace } from "./sqlmap-workspace";

const TOOL_KEY = "workspace-toolkit-v1";
const RESULT_KEY = "workspace-results-v1";

export function ToolWorkspace({ page, navigate }: { page: string; navigate: (page: string) => void }) {
  const [legacyTools, setLegacyTools] = useState<Tool[]>([]);
  const tools = mergeCatalog(curatedTools, legacyTools);
  const [results, setResults] = useState<Result[]>([]);
  const [ready, setReady] = useState(false);
  const [warning, setWarning] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [currentResult, setCurrentResult] = useState<Result | null>(null);
  const [running, setRunning] = useState(false);
  const [stacked, setStacked] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setLegacyTools(loadList(localStorage.getItem(TOOL_KEY), validateTool, MAX_TOOLS));
      setResults(loadList(localStorage.getItem(RESULT_KEY), validateResult, MAX_RESULTS * 2));
    } catch { setWarning("Browser storage is unavailable; changes will last only for this session."); }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      // Run history stores metadata only until the user explicitly saves an output.
      localStorage.setItem(RESULT_KEY, JSON.stringify(results.map(r => r.saved ? r : { ...r, output: "" })));
    } catch { setWarning("Changes could not be saved to this browser."); }
  }, [ready, results]);

  const tool = tools.find(t => t.id === selected);
  const visibleResult = currentResult?.toolId === tool?.id ? currentResult : null;
  const inCatalog = page === "All Tools" || categories.includes(page as Category);
  const filtered = tools.filter(t => (page === "All Tools" || t.category === page) &&
    (t.name + " " + t.description).toLowerCase().includes(search.toLowerCase()));
  const openTool = (t: Tool) => {
    setSelected(t.id); setInput(""); setCurrentResult(null); setError("");
    navigate("Tool detail");
  };
  const execute = async () => {
    if (!tool || running || tool.operation === "reference") return;
    setRunning(true); setError(""); setCurrentResult(null);
    let output: string;
    let status: Result["status"] = "completed";
    try { output = await runUtility(tool.operation, input); }
    catch (e) { output = e instanceof Error ? e.message : "Utility failed."; status = "failed"; }
    const result: Result = { id: crypto.randomUUID(), toolId: tool.id, toolName: tool.name, at: new Date().toISOString(), output, status, saved: false };
    setResults(prev => [result, ...prev.filter(r => !r.saved)].slice(0, MAX_RESULTS).concat(prev.filter(r => r.saved)));
    setCurrentResult(result); setRunning(false);
  };
  const saveResult = (r: Result) => {
    if (results.filter(x => x.saved).length >= MAX_RESULTS) { setError("Saved results limit reached. Delete an old result first."); return; }
    setResults(prev => [{ ...r, saved: true }, ...prev.filter(x => x.id !== r.id)]);
    if (currentResult?.id === r.id) setCurrentResult({ ...r, saved: true });
  };
  const renderResults = (savedOnly: boolean) => {
    const list = results.filter(r => !savedOnly || r.saved);
    return <div className="tool-list">{list.length ? list.map(r => <article className="tool-record" key={r.id}>
      <div className="tool-record-title"><strong>{r.toolName}</strong><span className={r.status === "completed" ? "tool-success" : "tool-error"}>{r.status}</span></div>
      <small>{new Date(r.at).toLocaleString()}{r.saved ? " · Saved" : ""}</small>
      {r.output && r.saved && <pre className="tool-output">{r.output}</pre>}
      {!r.saved && <p className="tool-muted">Run recorded. Output is retained only when explicitly saved.</p>}
      {r.saved && <button className="tool-secondary" onClick={() => { if (window.confirm("Delete this saved result?")) setResults(prev => prev.filter(x => x.id !== r.id)); }}>Delete result</button>}
    </article>) : <div className="tool-empty">{savedOnly ? "No saved results yet." : "No executions recorded yet."}</div>}</div>;
  };

  if (!ready) return <p role="status">Loading toolkit…</p>;
  return <section className="tool-workspace">
    {warning && <p role="alert" className="tool-warning">{warning}</p>}
    <div className="tool-local-notice">Local browser workspace · No account sync yet. Avoid storing secrets or sensitive data on shared computers.</div>
    {page === "Overview" && <>
      <div className="tool-heading"><div><h1>Overview</h1></div></div>
      <div className="tool-metrics">
        <button onClick={() => navigate("All Tools")}><small>Registered tools</small><strong>{tools.length}</strong></button>
        <button onClick={() => navigate("History")}><small>Recorded runs</small><strong>{results.length}</strong></button>
        <button onClick={() => navigate("Saved Results")}><small>Saved results</small><strong>{results.filter(r => r.saved).length}</strong></button>
      </div>
      <h2>Categories</h2><div className="tool-categories">{categories.map(c => <button key={c} onClick={() => navigate(c)}><strong>{c}</strong><small>{tools.filter(t => t.category === c).length} registered</small></button>)}</div>
      <h2>Recent runs</h2>{renderResults(false)}
    </>}
    {inCatalog && <>
      <div className="tool-heading"><div><h1>{page}</h1><p>{filtered.length} registered {filtered.length === 1 ? "tool" : "tools"}</p></div></div>
      <input className="tool-input" aria-label="Search tools" placeholder="Search name or description…" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="tool-list">{filtered.length ? filtered.map(t => <button className="tool-entry" key={t.id} onClick={() => openTool(t)}><span className="tool-entry-icon">{t.operation === "reference" ? "↗" : "⌘"}</span><span><strong>{t.name}</strong><small>{t.description || operations[t.operation]}</small></span><span className="tool-entry-type">{t.category} · {t.operation === "reference" ? "Reference" : "Local"}</span><span aria-hidden>›</span></button>) : <div className="tool-empty"><strong>{search ? "No matching tools" : "No tools registered"}</strong><p>{search ? "Try another search." : "No tools have been added to this category yet."}</p></div>}</div>
    </>}
    {page === "Tool detail" && tool?.operation === "nmap" ? <><div className="tool-heading"><div><h1>Nmap Network Scanner</h1><p>Network Tools · Remote scan workspace</p></div></div><NmapWorkspace /><button className="tool-secondary" onClick={() => navigate("All Tools")}>← All Tools</button></> : null}
    {page === "Tool detail" && tool && ["dns", "httpx", "whatweb", "katana"].includes(tool.operation) ? <><div className="tool-heading"><div><h1>{tool.name}</h1><p>{tool.category} · Reconnaissance workspace</p></div></div><ReconWorkspace mode={tool.operation as "dns" | "httpx" | "whatweb" | "katana"} /><button className="tool-secondary" onClick={() => navigate("All Tools")}>← All Tools</button></> : null}
    {page === "Tool detail" && tool?.operation === "sqlmap" ? <><div className="tool-heading"><div><h1>SQLmap</h1><p>Web Security · SQL injection assessment</p></div></div><SqlmapWorkspace /><button className="tool-secondary" onClick={() => navigate("All Tools")}>← All Tools</button></> : null}
    {page === "Tool detail" && tool?.operation === "nuclei" ? <><div className="tool-heading"><div><h1>Nuclei Vulnerability Scanner</h1><p>Web Security · Template-based vulnerability detection</p></div></div><NucleiWorkspace /><button className="tool-secondary" onClick={() => navigate("All Tools")}>← All Tools</button></> : null}\n    {page === "Tool detail" && tool?.operation === "nikto" ? <><div className="tool-heading"><div><h1>Nikto</h1><p>Web Security · Remote scan workspace</p></div></div><NiktoWorkspace /><button className="tool-secondary" onClick={() => navigate("All Tools")}>← All Tools</button></> : null}
    {page === "Tool detail" && (tool && !["nikto", "nuclei", "sqlmap", "dns", "httpx", "whatweb", "katana"].includes(tool.operation) ? <>
      <div className="tool-heading"><div><h1>{tool.name}</h1><p>{tool.category} · {operations[tool.operation]}</p></div>{tool.operation !== "reference" && <div className="panel-layout" aria-label="Panel layout"><button aria-pressed={!stacked} onClick={() => setStacked(false)} type="button">Side by side</button><button aria-pressed={stacked} onClick={() => setStacked(true)} type="button">Stacked</button></div>}</div>
      {tool.description && <p className="tool-description">{tool.description}</p>}
      {tool.operation === "reference" ? <div className="tool-empty">Reference entry. No execution is configured.</div> : <div className={`tool-panels ${stacked ? "is-stacked" : ""}`}>
        <section className="tool-panel"><header>Input configuration</header><label htmlFor="utility-input">Text input</label><textarea id="utility-input" className="tool-input tool-editor" maxLength={INPUT_LIMIT} value={input} onChange={e => setInput(e.target.value)} placeholder="Enter text to process locally…" /><div className="tool-actions"><button className="tool-primary" disabled={running} onClick={() => void execute()}>{running ? "Running…" : "Run utility"}</button><small>{input.length} / {INPUT_LIMIT}</small></div></section>
        <section className="tool-panel"><header>Output <span>{running ? "Running" : visibleResult?.status ?? "Ready"}</span></header><pre className="tool-output tool-output-main" role="status">{visibleResult?.output || "Run the utility to view its output."}</pre>{visibleResult && <button className="tool-secondary" disabled={visibleResult.saved} onClick={() => saveResult(visibleResult)}>{visibleResult.saved ? "Saved" : "Save result"}</button>}{error && <p role="alert" className="tool-error">{error}</p>}</section>
      </div>}
      <button className="tool-secondary" onClick={() => navigate("All Tools")}>← All Tools</button>
    </> : <div className="tool-empty">Select a tool from All Tools.</div>)}
    {(page === "History" || page === "Saved Results") && <><div className="tool-heading"><div><h1>{page}</h1><p>{page === "History" ? "Recorded local utility executions" : "Outputs you chose to retain in this browser"}</p></div></div>{renderResults(page === "Saved Results")}</>}
  </section>;
}
