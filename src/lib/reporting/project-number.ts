/**
 * Extracts a leading project number while preserving internal hyphens.
 * Example: "26-120 - Four Seasons Jackson Hole - BDT" -> "26-120".
 */
export function parseProjectNumber(projectName: string): string | null {
  const match = projectName.trim().match(/^([0-9]+(?:-[0-9]+)*)\b/);
  return match?.[1] ?? null;
}

/**
 * The label for a project: its name, prefixed with the project number only when the name does
 * not already start with it. Teamwork names usually carry the number ("26-149 - Ritz Carlton"),
 * so prefixing it again would repeat it ("26-149 · 26-149 - Ritz Carlton").
 */
export function projectDisplayName(name: string, projectNumber: string | null | undefined): string {
  const number = projectNumber?.trim();
  const label = name.trim();
  if (!number) return label;
  if (label.startsWith(number) && !/[0-9A-Za-z]/.test(label.charAt(number.length))) return label;
  return label ? `${number} - ${label}` : number;
}
