import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { POPULAR_SEARCHES } from "../popular-searches";

// Suggestions have shipped before that led to empty results pages. Each one
// must match a seeded grocery or household item.
describe("POPULAR_SEARCHES", () => {
  const seed = readFileSync(join(process.cwd(), "prisma/seed.ts"), "utf8").toLowerCase();
  const productNames = [...seed.matchAll(/namebrandproductname: "([^"]+)"/g)].map((m) => m[1]);

  it.each(POPULAR_SEARCHES.map((s) => [s.label, s.query]))(
    "%s resolves to a seeded item",
    (_label, query) => {
      expect(productNames.some((name) => name.includes(query))).toBe(true);
    }
  );

  it("suggests groceries, not drugs", () => {
    expect(POPULAR_SEARCHES.map((s) => s.query)).not.toContain("ibuprofen");
  });
});
