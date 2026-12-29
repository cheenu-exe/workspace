export const themes = [
  { id: "ember", name: "Ember" },
  { id: "cobalt", name: "Cobalt" },
  { id: "sage", name: "Sage" },
] as const;
export type WorkspaceTheme = typeof themes[number]["id"];

export function parseTheme(value: string | null): WorkspaceTheme {
  if (value === "light" || value === "sage") return "sage";
  if (value === "cobalt") return "cobalt";
  return "ember";
}
