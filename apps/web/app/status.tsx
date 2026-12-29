"use client";

import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { fetchHealth, type Health } from "@/lib/health";

export function HealthProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const LABELS: Record<"backend" | "database", Record<Health, string>> = {
  backend: {
    connecting: "Connecting… (the backend may be waking up)",
    online: "Backend responding",
    degraded: "Backend responding",
    offline: "Backend could not be verified",
  },
  database: {
    connecting: "Checking database…",
    online: "Database connected",
    degraded: "Database unreachable",
    offline: "Database status unknown",
  },
};

export function Status({ service }: { service: "backend" | "database" }) {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["health"],
    queryFn: () => fetchHealth(),
    // Manual refresh avoids keeping a free Render instance awake.
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  const health = isError ? "offline" : (data ?? "connecting");
  const healthy = health === "online" || (health === "degraded" && service === "backend");
  const color = healthy ? "bg-success" : health === "offline" ? "bg-error" : "bg-warning";
  return (
    <>
      <p role="status" className="flex items-center gap-2 text-muted">
        <span aria-hidden className={`size-2 rounded-full ${color}`} />
        {LABELS[service][health]}
      </p>
      {service === "backend" && (
        <button type="button" className="health-refresh" disabled={isFetching} onClick={() => void refetch()}>
          {isFetching ? "Checking…" : "Refresh status"}
        </button>
      )}
    </>
  );
}
