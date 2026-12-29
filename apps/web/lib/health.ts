export type Health = "connecting" | "online" | "degraded" | "offline";

export async function fetchHealth(fetcher: typeof fetch = fetch): Promise<Health> {
  // Render's free tier takes about a minute to wake, so wait longer than that.
  const response = await fetcher("/api/health/ready", {
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  if (response.ok) return "online";
  const body = await response.json().catch(() => null);
  if (body?.database === "unreachable") return "degraded";
  throw new Error(`API returned ${response.status}`);
}
