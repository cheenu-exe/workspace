import { describe, expect, it } from "vitest";
import { fetchHealth } from "../lib/health";

const respond = (status: number, body: string) => async () => new Response(body, { status });

describe("fetchHealth", () => {
  it("is online when the API is ready", async () => {
    expect(await fetchHealth(respond(200, '{"database":"ok"}'))).toBe("online");
  });
  it("is degraded when only the database is down", async () => {
    expect(await fetchHealth(respond(503, '{"database":"unreachable"}'))).toBe("degraded");
  });
  it("throws on a gateway error page", async () => {
    await expect(fetchHealth(respond(502, "<html>"))).rejects.toThrow("502");
  });
});
