export function normalizeSourcePath(path: string): string | null {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized.endsWith(".md") || normalized.split("/").includes("..")) return null;
  return normalized;
}

export function matchesSearch(values: string[], query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase("ru-RU");
  if (!normalizedQuery) return true;
  return values.some((value) => value.toLocaleLowerCase("ru-RU").includes(normalizedQuery));
}

export function isRepairComplete(repair: { mismatch: string; rule: string; nextCue: string }): boolean {
  return Object.values(repair).every((value) => value.trim().length >= 8);
}

export function scorePercent(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((Math.max(0, correct) / total) * 100);
}
