import { describe, it, expect } from "vitest";
import {
  collapseToHubs,
  rankAlternatives,
  summarizeHub,
  toAlternativeView,
  type AlternativeRowInput,
} from "../hub";

function alt(overrides: Partial<AlternativeRowInput> = {}): AlternativeRowInput {
  return {
    id: "a1",
    slug: "great-value-tuna-vs-bumble-bee",
    genericProductName: "Great Value Chunk Light Tuna",
    genericBrand: "Great Value",
    genericStore: "Walmart",
    genericPrice: 1,
    nameBrand: "Bumble Bee",
    nameBrandPrice: 2,
    equivalenceBasis: "UNVERIFIED",
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    votes: [],
    ...overrides,
  };
}

const votes = (...values: Array<"SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT">) =>
  values.map((value) => ({ value }));

describe("toAlternativeView", () => {
  it("converts prices, computes savings, and tallies real votes", () => {
    const view = toAlternativeView(alt({ votes: votes("SAME_QUALITY", "CLOSE_ENOUGH") }));
    expect(view).toMatchObject({
      id: "a1",
      productName: "Great Value Chunk Light Tuna",
      brand: "Great Value",
      store: "Walmart",
      price: 1,
      savings: 50,
      counts: { sameQuality: 1, closeEnough: 1, notWorthIt: 0 },
      read: { kind: "early", top: null },
      fact: null,
    });
  });

  it("accepts Decimal-like prices", () => {
    const view = toAlternativeView(alt({ genericPrice: { toString: () => "2.50" } }));
    expect(view.price).toBe(2.5);
  });

  it("surfaces a sourced fact when one is asserted", () => {
    const view = toAlternativeView(
      alt({
        equivalenceBasis: "SAME_MANUFACTURER",
        equivalenceSource: "Made by Bumble Bee Foods",
        equivalenceSourceUrl: "https://example.com/source",
      })
    );
    expect(view.fact).not.toBeNull();
    expect(view.fact?.sourceUrl).toBe("https://example.com/source");
  });
});

describe("rankAlternatives", () => {
  it("orders by verdict strength, then votes, then savings", () => {
    const ranked = rankAlternatives(
      [
        alt({ id: "pending-cheap", genericPrice: 0.5 }),
        alt({ id: "pending-dear", genericPrice: 1.5 }),
        alt({
          id: "worth-it",
          votes: votes("SAME_QUALITY", "SAME_QUALITY", "SAME_QUALITY", "SAME_QUALITY", "NOT_WORTH_IT"),
        }),
        alt({
          id: "stick",
          votes: votes("NOT_WORTH_IT", "NOT_WORTH_IT", "NOT_WORTH_IT", "NOT_WORTH_IT", "SAME_QUALITY"),
        }),
      ].map(toAlternativeView)
    );
    expect(ranked.map((a) => a.id)).toEqual(["worth-it", "stick", "pending-cheap", "pending-dear"]);
  });

  it("does not mutate its input", () => {
    const input = [alt({ id: "b", genericPrice: 1.5 }), alt({ id: "a", genericPrice: 0.5 })].map(
      toAlternativeView
    );
    rankAlternatives(input);
    expect(input.map((a) => a.id)).toEqual(["b", "a"]);
  });
});

describe("summarizeHub", () => {
  it("summarises alternatives for a card", () => {
    const card = summarizeHub({
      slug: "bumble-bee-chunk-light-tuna",
      name: "Chunk Light Tuna",
      brand: "Bumble Bee",
      category: { icon: "🛒" },
      alternatives: [
        alt({ id: "a1", genericPrice: 1, votes: votes("SAME_QUALITY") }),
        alt({ id: "a2", genericBrand: "Kirkland", genericPrice: 1.5 }),
      ],
    });
    expect(card).toMatchObject({
      slug: "bumble-bee-chunk-light-tuna",
      categoryIcon: "🛒",
      alternativeCount: 2,
      bestSavings: 50,
      totalVotes: 1,
      topAlternative: { brand: "Great Value", read: { kind: "early", top: "SAME_QUALITY" } },
    });
  });

  it("has no top alternative when there are none", () => {
    const card = summarizeHub({ slug: "x", name: "X", brand: "Y", category: null, alternatives: [] });
    expect(card.topAlternative).toBeNull();
    expect(card.bestSavings).toBeNull();
    expect(card.categoryIcon).toBe("📦");
  });
});

describe("collapseToHubs", () => {
  const row = (id: string, hub: string | null, price = 1) => ({
    id,
    slug: `pair-${id}`,
    genericPrice: price,
    nameBrandPrice: 2,
    category: { icon: "🛒" },
    brandItemSlug: hub,
    brandItemName: hub ? "Chunk Light Tuna" : null,
    brandItemBrand: hub ? "Bumble Bee" : null,
  });

  it("collapses rows of the same hub into one hub entry at the first position", () => {
    const collapsed = collapseToHubs([row("1", "tuna"), row("2", null), row("3", "tuna", 0.5)]);
    expect(collapsed.map((c) => c.kind)).toEqual(["hub", "pair"]);
    expect(collapsed[0]).toMatchObject({
      kind: "hub",
      slug: "tuna",
      name: "Chunk Light Tuna",
      brand: "Bumble Bee",
      alternativeCount: 2,
      bestSavings: 75,
    });
  });
});
