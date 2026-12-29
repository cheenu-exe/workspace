import { describe, expect, it } from "vitest";
import { parseTheme, themes } from "../lib/workspace-theme";
describe("workspace theme preferences", () => {
  it("supports all current theme IDs", () => {
    themes.forEach(theme => expect(parseTheme(theme.id)).toBe(theme.id));
  });
  it("migrates previous preferences", () => {
    expect(parseTheme("dark")).toBe("ember");
    expect(parseTheme("light")).toBe("sage");
  });
  it("defaults to Ember for missing or unsupported settings", () => {
    expect(parseTheme(null)).toBe("ember");
    expect(parseTheme("unexpected")).toBe("ember");
  });
});
