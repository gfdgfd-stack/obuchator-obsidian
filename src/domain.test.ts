import { describe, expect, it } from "vitest";
import { isRepairComplete, matchesSearch, normalizeSourcePath, scorePercent } from "./domain";

describe("native plugin domain helpers", () => {
  it("normalizes safe Markdown paths", () => {
    expect(normalizeSourcePath("/folder\\note.md")).toBe("folder/note.md");
    expect(normalizeSourcePath("folder/../secret.md")).toBeNull();
    expect(normalizeSourcePath("folder/image.png")).toBeNull();
  });

  it("matches Russian search without case sensitivity", () => {
    expect(matchesSearch(["Алгоритмы", "python/basics.md"], "АЛГОР")).toBe(true);
    expect(matchesSearch(["Алгоритмы"], "графы")).toBe(false);
    expect(matchesSearch(["Алгоритмы"], "   ")).toBe(true);
  });

  it("requires a meaningful three-part error repair", () => {
    expect(isRepairComplete({ mismatch: "Перепутал порядок", rule: "Сначала условие", nextCue: "Проверить знак" })).toBe(true);
    expect(isRepairComplete({ mismatch: "Коротко", rule: "Сначала условие", nextCue: "Проверить знак" })).toBe(false);
  });

  it("calculates a stable percentage", () => {
    expect(scorePercent(2, 3)).toBe(67);
    expect(scorePercent(0, 0)).toBe(0);
  });
});
