import { describe, expect, it } from "vitest";
import { curatedTools, mergeCatalog } from "../lib/tool-catalog";
import type { Tool } from "../lib/toolkit";

const sample: Tool = { id: "sample", name: "Sample", category: "Custom Tools", description: "", operation: "json" };

describe("code-managed catalog", () => {
  it("preserves curated tool entries without legacy override", () => {
    expect(mergeCatalog(curatedTools, [])).toContainEqual(expect.objectContaining({ id: "nikto", operation: "nikto" }));
  });
  it("preserves legacy records without overriding reviewed entries", () => {
    const legacy = { ...sample, name: "Old name" };
    expect(mergeCatalog([sample], [legacy])).toEqual([sample]);
    expect(mergeCatalog([], [legacy])).toEqual([legacy]);
  });
  it("rejects invalid entries", () => {
    expect(mergeCatalog([], [{ ...sample, operation: "shell" } as unknown as Tool])).toEqual([]);
  });
});
