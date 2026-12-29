export type NiktoFinding = {
  id: string;
  severity: "high" | "medium" | "info";
  title: string;
  sourceLine: number;
};

export type NiktoReport = {
  id: string;
  name: string;
  target: string;
  importedAt: string;
  source: "imported" | "fixture";
  raw: string;
  findings: NiktoFinding[];
};

const severityFor = (line: string): NiktoFinding["severity"] => {
  if (/\b(CVE-\d{4}-\d+|OSVDB-\d+|SQL injection|remote code execution)\b/i.test(line)) return "high";
  if (/\b(outdated|directory listing|backup|default file|misconfigur|exposed|sensitive)\b/i.test(line)) return "medium";
  return "info";
};

function normalizeFinding(value: unknown, index: number): NiktoFinding | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const title = typeof item.title === "string" ? item.title : typeof item.message === "string" ? item.message : "";
  if (!title.trim()) return null;
  const severity = item.severity === "high" || item.severity === "medium" || item.severity === "info" ? item.severity : severityFor(title);
  return { id: `finding-${index + 1}`, severity, title: title.trim(), sourceLine: index + 1 };
}

export function parseNiktoReport(raw: string, name = "Imported report"): Omit<NiktoReport, "id" | "importedAt" | "source"> {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("The selected report is empty.");
  if (trimmed.length > 2_000_000) throw new Error("Report exceeds the 2 MB processing limit.");
  let target = "Target not specified";

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let parsed: unknown;
    try { parsed = JSON.parse(trimmed); } catch { throw new Error("The JSON report is malformed."); }
    const root = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown> | undefined;
    if (!root || typeof root !== "object") throw new Error("The JSON report must contain a report object.");
    target = typeof root.target === "string" ? root.target : typeof root.host === "string" ? root.host : target;
    const rows = Array.isArray(root.findings) ? root.findings : Array.isArray(root.vulnerabilities) ? root.vulnerabilities : [];
    const findings = rows.map(normalizeFinding).filter((item): item is NiktoFinding => item !== null);
    return { name, target, raw, findings };
  }

  const lines = trimmed.split(/\r?\n/);
  const findings: NiktoFinding[] = [];
  lines.forEach((line, index) => {
    const host = line.match(/^\s*\+\s*Target Hostname:\s*(.+)$/i);
    const ip = line.match(/^\s*\+\s*Target IP:\s*(.+)$/i);
    if (host) target = host[1].trim();
    else if (ip && target === "Target not specified") target = ip[1].trim();
    if (/^\s*\+\s/.test(line) && !/^\s*\+\s*(Target Hostname|Target IP|Start Time|End Time|Server):/i.test(line)) {
      const title = line.replace(/^\s*\+\s*/, "").trim();
      if (title) findings.push({ id: `finding-${findings.length + 1}`, severity: severityFor(title), title, sourceLine: index + 1 });
    }
  });
  if (!findings.length && !/nikto/i.test(trimmed)) throw new Error("This text does not look like Nikto output.");
  return { name, target, raw, findings };
}

export function buildNiktoFixture(): Omit<NiktoReport, "id" | "importedAt"> {
  const raw = [
    "- Nikto v2.x (TEST FIXTURE ONLY)",
    "+ Target Hostname: fixture.example.invalid",
    "+ Target IP: 192.0.2.10",
    "+ Server: fixture-server",
    "+ Example observation: security header not present",
    "+ Example observation: server configuration requires review",
    "+ Example observation: informational banner",
  ].join("\n");
  const parsed = parseNiktoReport(raw, "Nikto parser fixture (not a real scan)");
  return { ...parsed, source: "fixture" };
}
