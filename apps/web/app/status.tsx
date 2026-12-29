"use client";

import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { fetchHealth, type Health } from "@/lib/health";

const LABELS: Record<Health, [string, string]> = {
  connecting: ["Connecting… (a sleeping backend takes about a minute)", "bg-warning"],
  online: ["Backend and database connected", "bg-success"],
  degraded: ["Backend up, database unreachable", "bg-warning"],
  offline: ["Backend unreachable", "bg-error"],
};

function Indicator() {
  const { data, isError } = useQuery({
    queryKey: ["health"],
    queryFn: () => fetchHealth(),
    // Stops polling when the tab is hidden, so Render can spin down.
    refetchInterval: 60_000,
  });
  const [label, color] = LABELS[isError ? "offline" : (data ?? "connecting")];

  return (
    <p role="status" className="flex items-center gap-2 text-muted">
      <span aria-hidden className={`size-2 rounded-full ${color}`} />
      {label}
    </p>
  );
}

export function Status() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Indicator />
    </QueryClientProvider>
  );
}
