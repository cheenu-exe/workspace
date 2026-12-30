export const categories = ["Web Security", "Network Tools", "Steganography", "Custom Tools"] as const;
export type Category = (typeof categories)[number];
export const operations = {
  reference: "Reference notes (no execution)",
  sha256: "SHA-256 text digest",
  json: "JSON formatter",
  url: "Offline URL inspector",
  text: "Text statistics",
  nikto: "Remote Nikto web-server scan",\n  nuclei: "Template-based vulnerability detection",
  sqlmap: "Bounded SQL injection assessment",
  nmap: "Remote Nmap network and service scan",
  dns: "DNS record enumeration",
  httpx: "HTTP probing and response metadata",
  whatweb: "Web technology fingerprinting",
  katana: "Web crawling and endpoint discovery",
} as const;
export type Operation = keyof typeof operations;
export type Tool = {
  id: string;
  name: string;
  description: string;
  category: Category;
  operation: Operation;
};
export type Result = {
  id: string;
  toolId: string;
  toolName: string;
  at: string;
  output: string;
  saved: boolean;
  status: "completed" | "failed";
};
export const INPUT_LIMIT = 32_768;
export const MAX_TOOLS = 100;
export const MAX_RESULTS = 60;
export const OUTPUT_LIMIT = 8_192;

export function validateTool(data: unknown): data is Tool {
  if (!data || typeof data !== "object") return false;
  const t = data as Partial<Tool>;
  return typeof t.id === "string" && t.id.length <= 100 &&
    typeof t.name === "string" && !!t.name.trim() && t.name.length <= 80 &&
    typeof t.description === "string" && t.description.length <= 500 &&
    categories.includes(t.category as Category) &&
    typeof t.operation === "string" && Object.hasOwn(operations, t.operation);
}

export function validateResult(data: unknown): data is Result {
  if (!data || typeof data !== "object") return false;
  const r = data as Partial<Result>;
  return typeof r.id === "string" && r.id.length <= 100 &&
    typeof r.toolId === "string" && r.toolId.length <= 100 &&
    typeof r.toolName === "string" && r.toolName.length <= 80 &&
    typeof r.at === "string" && Number.isFinite(Date.parse(r.at)) &&
    typeof r.output === "string" && r.output.length <= OUTPUT_LIMIT &&
    typeof r.saved === "boolean" && (r.status === "completed" || r.status === "failed");
}

export function loadList<T>(raw: string | null, validate: (v: unknown) => v is T, max: number): T[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(validate).slice(0, max) : [];
  } catch { return []; }
}

export async function runUtility(operation: Operation, input: string): Promise<string> {
  if (input.length > INPUT_LIMIT) throw new Error("Input exceeds the local size limit.");
  let output: string;
  switch (operation) {
    case "sha256": {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
      output = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
      break;
    }
    case "json":
      try { output = JSON.stringify(JSON.parse(input), null, 2); }
      catch { throw new Error("Invalid JSON."); }
      break;
    case "url": {
      let url: URL;
      try { url = new URL(input.trim()); } catch { throw new Error("Enter a valid HTTP or HTTPS URL."); }
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only HTTP and HTTPS URLs are supported.");
      output = JSON.stringify({ scheme: url.protocol, hostname: url.hostname, port: url.port || "default", path: url.pathname, queryParameterCount: Array.from(url.searchParams.keys()).length }, null, 2);
      break;
    }
    case "text":
      output = JSON.stringify({ characters: Array.from(input).length, utf8Bytes: new TextEncoder().encode(input).length, words: input.trim() ? input.trim().split(/\s+/).length : 0, lines: input ? input.split(/\r\n|\r|\n/).length : 0 }, null, 2);
      break;
    default:
      throw new Error("This tool is a reference entry, not an executable utility.");
  }
  if (output.length > OUTPUT_LIMIT) throw new Error("Output exceeds the local size limit.");
  return output;
}
