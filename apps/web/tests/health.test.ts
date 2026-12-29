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

describe("invalid health payloads", () => {
  it("does not report an HTML success response as online", async () => {
    await expect(fetchHealth(respond(200, "<html>"))).rejects.toThrow("200");
  });
  it("does not report an unexpected JSON success as online", async () => {
    await expect(fetchHealth(respond(200, '{"status":"ok"}'))).rejects.toThrow("200");
  });
  it("does not mistake another status for database degradation", async () => {
    await expect(fetchHealth(respond(500, '{"database":"unreachable"}'))).rejects.toThrow("500");
  });
});
