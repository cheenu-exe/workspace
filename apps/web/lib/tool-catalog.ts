import { MAX_TOOLS, validateTool, type Tool } from "./toolkit";

// Entries are deliberately added in reviewed code changes, one tool at a time.
export const curatedTools: readonly Tool[] = [
  {
    id: "nmap",
    name: "Nmap",
    description: "Authorized network discovery, TCP port scanning and lightweight service detection.",
    category: "Network Tools",
    operation: "nmap",
  },
  {
    id: "dns",
    name: "DNS Enumeration",
    description: "Enumerate common DNS record types for an authorized public domain.",
    category: "Network Tools",
    operation: "dns",
  },
  {
    id: "httpx",
    name: "HTTPX",
    description: "Probe an authorized web host for status, title, headers and server metadata.",
    category: "Web Security",
    operation: "httpx",
  },
  {
    id: "whatweb",
    name: "WhatWeb",
    description: "Fingerprint common web technologies using response metadata and page signatures.",
    category: "Web Security",
    operation: "whatweb",
  },
  {
    id: "katana",
    name: "Katana",
    description: "Crawl same-origin pages and discover links and script endpoints with bounded depth.",
    category: "Web Security",
    operation: "katana",
  },
  {
    id: "sqlmap",
    name: "SQLmap",
    description: "Test an authorized parameterized URL for SQL injection using conservative detection settings.",
    category: "Web Security",
    operation: "sqlmap",
  },
  {
    id: "nuclei",
    name: "Nuclei",
    description: "Template-based vulnerability detection for exact allowlisted public hosts, with JSONL findings and reports.",
    category: "Web Security",
    operation: "nuclei",
  },
  {
    id: "nikto",
    name: "Nikto",
    description: "Authorized web-server scanner with findings, raw output and downloadable reports.",
    category: "Web Security",
    operation: "nikto",
  },
];

// Keep browser registrations from earlier deployments visible without allowing
// them to override definitions shipped with the application.
export function mergeCatalog(curated: readonly Tool[], legacy: readonly Tool[]): Tool[] {
  const result: Tool[] = [];
  const ids = new Set<string>();
  for (const tool of [...curated, ...legacy]) {
    if (!validateTool(tool) || ids.has(tool.id)) continue;
    ids.add(tool.id);
    result.push(tool);
    if (result.length >= MAX_TOOLS) break;
  }
  return result;
}
