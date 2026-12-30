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
