import { describe, expect, it } from "vitest";
import { curatedTools, mergeCatalog } from "../lib/tool-catalog";
import type { Tool } from "../lib/toolkit";

const sample: Tool = { id: "sample", name: "Sample", category: "Custom Tools", description: "", operation: "json" };

describe("code-managed catalog", () => {
  it("starts empty with no configured entries and preserves curated entries", () => {
    expect(mergeCatalog([], [])).toEqual([]);
    expect(mergeCatalog(curatedTools, [])).toEqual(curatedTools);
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
