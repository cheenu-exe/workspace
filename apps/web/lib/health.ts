export type Health = "connecting" | "online" | "degraded" | "offline";

export async function fetchHealth(fetcher: typeof fetch = fetch): Promise<Health> {
  const response = await fetcher("/api/health/ready", {
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  const body = await response.json().catch(() => null);
  if (response.ok && body?.database === "ok") return "online";
  if (response.status === 503 && body?.database === "unreachable") return "degraded";
  throw new Error(`Invalid health response (${response.status})`);
}
