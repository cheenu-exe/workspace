import { describe, expect, it } from "vitest";
import { runUtility, validateTool, loadList, INPUT_LIMIT } from "../lib/toolkit";

const tool = { id: "a", name: "Notes", category: "Custom Tools", description: "", operation: "reference" };

describe("manual registry", () => {
  it("accepts known utilities and reference records", () => {
    expect(validateTool(tool)).toBe(true);
    expect(validateTool({ ...tool, operation: "sha256" })).toBe(true);
  });
  it("rejects unsupported execution types and invalid category", () => {
    expect(validateTool({ ...tool, operation: "shell" })).toBe(false);
    expect(validateTool({ ...tool, category: "other" })).toBe(false);
    expect(validateTool({ ...tool, name: " " })).toBe(false);
  });
  it("handles corrupt persisted state", () => {
    expect(loadList("bad", validateTool, 5)).toEqual([]);
    expect(loadList(JSON.stringify([null, tool]), validateTool, 5)).toEqual([tool]);
  });
});

describe("local utilities", () => {
  it("produces a known SHA-256 digest", async () => {
    expect(await runUtility("sha256", "abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("formats JSON and rejects invalid input", async () => {
    expect(await runUtility("json", '{"a":1}')).toBe('{\n  "a": 1\n}');
    await expect(runUtility("json", "{")).rejects.toThrow("Invalid JSON");
  });
  it("parses URL structure without contacting a host", async () => {
    expect(JSON.parse(await runUtility("url", "https://example.test:443/path?q=1"))).toMatchObject({ hostname: "example.test", path: "/path", queryParameterCount: 1 });
    await expect(runUtility("url", "file:///tmp/test")).rejects.toThrow("Only HTTP");
  });
  it("counts text", async () => {
    expect(JSON.parse(await runUtility("text", "hello world"))).toMatchObject({ characters: 11, words: 2, lines: 1 });
  });
  it("rejects excessive input and reference execution", async () => {
    await expect(runUtility("text", "a".repeat(INPUT_LIMIT + 1))).rejects.toThrow("limit");
    await expect(runUtility("reference", "")).rejects.toThrow("not an executable utility");
  });
});
