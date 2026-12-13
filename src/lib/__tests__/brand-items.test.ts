import { describe, it, expect } from "vitest";
import {
  brandItemKey,
  levenshtein,
  normalizeKeyPart,
  planBrandItems,
  stripBrandPrefix,
  type PairForPlanning,
} from "../brand-items";

function pair(overrides: Partial<PairForPlanning> = {}): PairForPlanning {
  return {
    id: "c1",
    status: "APPROVED",
    nameBrand: "Bumble Bee",
    nameBrandProductName: "Bumble Bee Chunk Light Tuna",
    categoryId: "grocery-id",
    brandItemId: null,
    category: { slug: "grocery" },
    ...overrides,
  };
}

const opts = { excludeCategorySlugs: ["health-otc"] };

describe("normalizeKeyPart", () => {
  it("lowercases, drops trademark marks, and collapses punctuation", () => {
    expect(normalizeKeyPart("  Chips Ahoy!® Original  ")).toBe("chips ahoy original");
    expect(normalizeKeyPart("Mac & Cheese")).toBe("mac and cheese");
  });
});

describe("stripBrandPrefix", () => {
  it("removes a whole-word brand prefix", () => {
    expect(stripBrandPrefix("Bumble Bee", "Bumble Bee Chunk Light Tuna")).toBe("Chunk Light Tuna");
  });

  it("leaves the name alone when the brand is not a whole-word prefix", () => {
    expect(stripBrandPrefix("Ad", "Advil Ibuprofen")).toBe("Advil Ibuprofen");
  });

  it("keeps the name when it is only the brand", () => {
    expect(stripBrandPrefix("Coca-Cola", "Coca-Cola")).toBe("Coca-Cola");
  });

  it("leaves names without the brand alone", () => {
    expect(stripBrandPrefix("Post", "Honey Bunches of Oats")).toBe("Honey Bunches of Oats");
  });
});

describe("brandItemKey", () => {
  it("matches the same item with or without the brand in the product name", () => {
    expect(brandItemKey("Bumble Bee", "Bumble Bee Chunk Light Tuna")).toBe(
      brandItemKey("bumble bee", "Chunk Light Tuna")
    );
  });
});

describe("levenshtein", () => {
  it("counts single-character edits", () => {
    expect(levenshtein("ketchup", "ketchups")).toBe(1);
    expect(levenshtein("abc", "abc")).toBe(0);
    expect(levenshtein("", "abc")).toBe(3);
  });
});

describe("planBrandItems", () => {
  it("groups pairs for the same brand item into one hub", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1" }),
        pair({ id: "c2", nameBrandProductName: "Chunk Light Tuna" }),
      ],
      opts
    );
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({
      slug: "bumble-bee-chunk-light-tuna",
      name: "Chunk Light Tuna",
      brand: "Bumble Bee",
      categoryId: "grocery-id",
      status: "APPROVED",
      comparisonIds: ["c1", "c2"],
    });
  });

  it("excludes pharma categories", () => {
    const plan = planBrandItems([pair({ category: { slug: "health-otc" } })], opts);
    expect(plan.items).toEqual([]);
  });

  it("skips rows already attached to a hub and rejected rows", () => {
    const plan = planBrandItems(
      [pair({ id: "c1", brandItemId: "bi-1" }), pair({ id: "c2", status: "REJECTED" })],
      opts
    );
    expect(plan.items).toEqual([]);
  });

  it("is PENDING when no pair in the group is approved", () => {
    const plan = planBrandItems([pair({ status: "PENDING" })], opts);
    expect(plan.items[0].status).toBe("PENDING");
  });

  it("uses the most common category and reports groups that span categories", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1", categoryId: "a" }),
        pair({ id: "c2", categoryId: "b" }),
        pair({ id: "c3", categoryId: "b" }),
      ],
      opts
    );
    expect(plan.items[0].categoryId).toBe("b");
    expect(plan.mixedCategories).toEqual([
      { key: plan.items[0].key, categoryIds: ["a", "b"] },
    ]);
  });

  it("avoids slugs that are already taken", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1", nameBrand: "Heinz", nameBrandProductName: "Ketchup" }),
        pair({ id: "c2", nameBrand: "Heinz", nameBrandProductName: "Ketchup!" }),
      ],
      { ...opts, takenSlugs: new Set(["heinz-ketchup"]) }
    );
    // "Ketchup" and "Ketchup!" normalise to the same key, so this is one hub.
    expect(plan.items.map((i) => i.slug)).toEqual(["heinz-ketchup-2"]);
  });

  it("reports near-duplicate keys instead of merging them", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1", nameBrand: "Ocean Spray", nameBrandProductName: "Cranberry Juice" }),
        pair({ id: "c2", nameBrand: "OceanSpray", nameBrandProductName: "Cranberry Juice" }),
      ],
      opts
    );
    expect(plan.items).toHaveLength(2);
    expect(plan.nearDuplicates).toEqual([
      ["ocean spray|cranberry juice", "oceanspray|cranberry juice"],
    ]);
  });

  it("is deterministic regardless of input order", () => {
    const rows = [
      pair({ id: "c2", nameBrand: "Heinz", nameBrandProductName: "Ketchup" }),
      pair({ id: "c1" }),
    ];
    expect(planBrandItems(rows, opts)).toEqual(planBrandItems([...rows].reverse(), opts));
  });
});
