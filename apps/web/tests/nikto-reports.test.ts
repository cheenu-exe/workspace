import { describe, expect, it } from "vitest";
import { buildNiktoFixture, parseNiktoReport } from "../lib/nikto-reports";

describe("Nikto report parser", () => {
  it("parses real-format text lines without inventing observations", () => {
    const report = parseNiktoReport([
      "- Nikto v2.x",
      "+ Target Hostname: test.example",
      "+ Server: nginx",
      "+ /admin/: Directory listing found",
    ].join("\n"));
    expect(report.target).toBe("test.example");
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0].title).toBe("/admin/: Directory listing found");
  });

  it("parses JSON reports and preserves supplied findings", () => {
    const report = parseNiktoReport(JSON.stringify({
      target: "staging.example",
      findings: [{ severity: "high", title: "CVE-2024-12345 observation" }],
    }));
    expect(report.target).toBe("staging.example");
    expect(report.findings[0]).toMatchObject({ severity: "high", title: "CVE-2024-12345 observation" });
  });

  it("rejects empty and malformed reports", () => {
    expect(() => parseNiktoReport("  ")).toThrow("empty");
    expect(() => parseNiktoReport("{broken")).toThrow("malformed");
    expect(() => parseNiktoReport("not a scan")).toThrow("does not look");
  });

  it("marks parser fixture clearly and never treats it as an imported scan", () => {
    const fixture = buildNiktoFixture();
    expect(fixture.source).toBe("fixture");
    expect(fixture.name).toContain("not a real scan");
    expect(fixture.findings.length).toBeGreaterThan(0);
  });
});
