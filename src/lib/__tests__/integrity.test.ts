import { describe, it, expect } from "vitest";
import { planIntegrityFix, PHARMA_CATEGORY_SLUGS } from "../integrity";

function comparison(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp-1",
    slug: "kirkland-tuna-vs-bumble-bee-tuna",
    status: "APPROVED",
    verdict: "SAME_QUALITY",
    confidenceScore: 89,
    totalVotes: 312,
    category: { slug: "grocery" },
    votes: [] as { value: "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" }[],
    ...overrides,
  };
}

describe("planIntegrityFix", () => {
  it("zeroes counters that no Vote rows support", () => {
    const plan = planIntegrityFix([comparison()]);

    expect(plan.counterResets).toEqual([
      { id: "cmp-1", verdict: "PENDING", confidenceScore: 0, totalVotes: 0 },
    ]);
  });

  it("rewrites counters to match real Vote rows rather than blanking them", () => {
    const plan = planIntegrityFix([
      comparison({
        votes: [
          { value: "SAME_QUALITY" },
          { value: "SAME_QUALITY" },
          { value: "SAME_QUALITY" },
          { value: "SAME_QUALITY" },
          { value: "CLOSE_ENOUGH" },
          { value: "NOT_WORTH_IT" },
        ],
      }),
    ]);

    expect(plan.counterResets).toHaveLength(1);
    expect(plan.counterResets[0].totalVotes).toBe(6);
    expect(plan.counterResets[0].verdict).toBe("SAME_QUALITY");
  });

  it("leaves already-correct counters alone", () => {
    const plan = planIntegrityFix([
      comparison({ verdict: "PENDING", confidenceScore: 0, totalVotes: 0 }),
    ]);

    expect(plan.counterResets).toHaveLength(0);
  });

  // Grocery is now the main experience. Its answer is the community's, so a
  // missing sourced basis is no reason to hide it.
  it("never plans to unpublish anything", () => {
    const plan = planIntegrityFix([
      comparison({ id: "g-1", category: { slug: "grocery" } }),
      comparison({ id: "rx-1", category: { slug: "health-otc" } }),
      comparison({ id: "x-1", category: null }),
    ]);
    expect(plan).not.toHaveProperty("unpublishIds");
  });

  it("exposes the pharma category slugs it uses", () => {
    expect(PHARMA_CATEGORY_SLUGS).toContain("health-otc");
  });

  // The seed marked 58 entries CONFIRMED while supplying only 5 citations.
  // Display already downgrades these, but the stored tier should be corrected
  // too so exports, admin views, and future queries do not repeat the claim.
  it("downgrades evidence claiming confirmation with no citation", () => {
    const plan = planIntegrityFix([
      comparison({
        evidence: [
          { id: "ev-1", confidence: "CONFIRMED", url: null },
          { id: "ev-2", confidence: "CONFIRMED", url: "https://fda.gov/x" },
          { id: "ev-3", confidence: "COMMUNITY", url: null },
        ],
      }),
    ]);

    expect(plan.evidenceDowngrades).toEqual([
      { id: "ev-1", confidence: "COMMUNITY" },
    ]);
  });

  it("reports no evidence downgrades when every claim is cited", () => {
    const plan = planIntegrityFix([
      comparison({ evidence: [{ id: "ev-1", confidence: "CONFIRMED", url: "https://x" }] }),
    ]);
    expect(plan.evidenceDowngrades).toEqual([]);
  });

  it("tolerates a comparison with no evidence at all", () => {
    const plan = planIntegrityFix([comparison()]);
    expect(plan.evidenceDowngrades).toEqual([]);
  });
});
