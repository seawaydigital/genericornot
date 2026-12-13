import { describe, it, expect } from "vitest";
import {
  getComparisonMetadata,
  getCategoryMetadata,
  getComparisonJsonLd,
  serializeJsonLd,
  getHubMetadata,
  getHubJsonLd,
} from "../seo";

const baseComparison = {
  genericProductName: "Ibuprofen",
  genericBrand: "Kirkland",
  genericStore: "Costco",
  genericPrice: 12.99,
  nameBrandProductName: "Advil",
  nameBrand: "Pfizer",
  nameBrandPrice: 24.99,
  slug: "kirkland-ibuprofen-vs-advil",
  verdict: "SAME_QUALITY",
  confidenceScore: 85,
  totalVotes: 50,
  category: { name: "Health & Medicine", slug: "health-medicine" },
};

describe("getComparisonMetadata", () => {
  it("leads with name brand product name in title", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.title).toContain("Advil");
    expect(meta.title).toContain("Pfizer");
  });

  it("mentions 'Generic Alternative' in title", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.title).toContain("Generic Alternative");
  });

  it("includes site name in title", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.title).toContain("GenericOrNot");
  });

  it("includes description with store name", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.description).toContain("Costco");
  });

  it("includes verdict in description", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.description).toContain("Same Quality");
  });

  it("includes vote count in description", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.description).toContain("50");
  });

  it("includes singular 'vote' for exactly 1 vote", () => {
    const meta = getComparisonMetadata({ ...baseComparison, totalVotes: 1, verdict: "PENDING" });
    expect(meta.description).toContain("1 vote");
    expect(meta.description).not.toContain("1 votes");
  });

  it("makes no community claim when there are no votes", () => {
    const meta = getComparisonMetadata({
      ...baseComparison,
      totalVotes: 0,
      verdict: "PENDING",
    });
    expect(meta.description).not.toContain("Community verdict");
    expect(meta.description).not.toContain("0 vote");
  });

  it("sets correct canonical URL", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.alternates?.canonical).toBe(
      "https://genericornot.com/compare/kirkland-ibuprofen-vs-advil"
    );
  });

  it("sets openGraph url", () => {
    const meta = getComparisonMetadata(baseComparison);
    const og = meta.openGraph as Record<string, unknown>;
    expect(og?.url).toContain("kirkland-ibuprofen-vs-advil");
  });

  it("sets twitter card to summary", () => {
    const meta = getComparisonMetadata(baseComparison);
    const twitter = meta.twitter as Record<string, unknown>;
    expect(twitter?.card).toBe("summary");
  });

  it("handles CLOSE_ENOUGH verdict in description", () => {
    const meta = getComparisonMetadata({ ...baseComparison, verdict: "CLOSE_ENOUGH" });
    expect(meta.description).toContain("Close Enough");
  });

  it("handles NOT_WORTH_IT verdict in description", () => {
    const meta = getComparisonMetadata({ ...baseComparison, verdict: "NOT_WORTH_IT" });
    expect(meta.description).toContain("Not Worth It");
  });

  it("handles PENDING verdict in description", () => {
    const meta = getComparisonMetadata({ ...baseComparison, verdict: "PENDING" });
    expect(meta.description).toContain("Pending");
  });
});

describe("getCategoryMetadata", () => {
  const category = {
    name: "Grocery",
    slug: "grocery",
    icon: "🛒",
    comparisonCount: 42,
  };

  it("includes category name in title", () => {
    const meta = getCategoryMetadata(category);
    expect(meta.title).toContain("Grocery");
  });

  it("includes site name in title", () => {
    const meta = getCategoryMetadata(category);
    expect(meta.title).toContain("GenericOrNot");
  });

  it("sets canonical URL with category slug", () => {
    const meta = getCategoryMetadata(category);
    expect(meta.alternates?.canonical).toBe("https://genericornot.com/categories/grocery");
  });

  it("uses provided description when present", () => {
    const meta = getCategoryMetadata({ ...category, description: "Custom description" });
    expect(meta.description).toBe("Custom description");
  });

  it("generates default description when no description provided", () => {
    const meta = getCategoryMetadata(category);
    expect(meta.description).toContain("Grocery");
  });

  it("includes comparison count in auto-generated description", () => {
    const meta = getCategoryMetadata(category);
    expect(meta.description).toContain("42");
  });
});

describe("getComparisonJsonLd", () => {
  it("returns correct @context and @type", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    expect(jsonLd["@context"]).toBe("https://schema.org");
    expect(jsonLd["@type"]).toBe("Product");
  });

  it("includes product name", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    expect(jsonLd.name).toBe("Advil");
  });

  it("includes the comparison URL", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    expect(jsonLd.url).toContain("kirkland-ibuprofen-vs-advil");
  });

  it("includes category when present", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    expect(jsonLd.category).toBe("Health & Medicine");
  });

  it("includes offers when prices are provided", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    const offers = jsonLd.offers as object[];
    expect(offers).toHaveLength(2);
  });

  it("omits offers when no prices provided", () => {
    const noPrice = { ...baseComparison, genericPrice: null, nameBrandPrice: null };
    const jsonLd = getComparisonJsonLd(noPrice) as Record<string, unknown>;
    const offers = jsonLd.offers as object[];
    expect(offers).toHaveLength(0);
  });

  // We do not collect star ratings. Votes express whether a generic is
  // *equivalent to another product*, which is not the same claim as "users
  // rated this product 5/5". Emitting aggregateRating misrepresents that to
  // Google as a product star rating, so it is never emitted.
  it("never emits aggregateRating, even with many votes", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    expect(jsonLd.aggregateRating).toBeUndefined();
  });

  it("never emits aggregateRating for a NOT_WORTH_IT verdict", () => {
    const comparison = { ...baseComparison, verdict: "NOT_WORTH_IT", totalVotes: 500 };
    const jsonLd = getComparisonJsonLd(comparison) as Record<string, unknown>;
    expect(jsonLd.aggregateRating).toBeUndefined();
  });

  it("never emits aggregateRating when there are no votes at all", () => {
    const noVotes = { ...baseComparison, totalVotes: 0, verdict: "PENDING" };
    const jsonLd = getComparisonJsonLd(noVotes) as Record<string, unknown>;
    expect(jsonLd.aggregateRating).toBeUndefined();
  });

  it("includes verdict in description", () => {
    const jsonLd = getComparisonJsonLd(baseComparison) as Record<string, unknown>;
    expect(jsonLd.description).toContain("Same Quality");
  });
});

describe("brand name de-duplication", () => {
  // Seed data usually stores the product name with the brand already in it
  // ("Prilosec OTC (Omeprazole 20mg)" under brand "Prilosec"), so naively
  // prefixing the brand produces "Prilosec Prilosec OTC …" in titles.
  const prefixed = {
    ...baseComparison,
    nameBrand: "Prilosec",
    nameBrandProductName: "Prilosec OTC (Omeprazole 20mg)",
    genericBrand: "Equate",
    genericProductName: "Equate Omeprazole 20mg",
  };

  it("does not repeat the name brand in the title when the product name already starts with it", () => {
    const meta = getComparisonMetadata(prefixed);
    expect(meta.title).toBe("Prilosec OTC (Omeprazole 20mg) — Generic Alternative | GenericOrNot");
  });

  it("does not repeat either brand in the description", () => {
    const meta = getComparisonMetadata(prefixed);
    expect(meta.description).not.toContain("Prilosec Prilosec");
    expect(meta.description).not.toContain("Equate Equate");
  });

  it("does not repeat either brand in the JSON-LD description", () => {
    const ld = getComparisonJsonLd(prefixed) as { description: string };
    expect(ld.description).not.toContain("Prilosec Prilosec");
    expect(ld.description).not.toContain("Equate Equate");
  });

  it("matches the brand prefix case-insensitively", () => {
    const meta = getComparisonMetadata({
      ...prefixed,
      nameBrand: "PRILOSEC",
    });
    expect(meta.title).toBe("Prilosec OTC (Omeprazole 20mg) — Generic Alternative | GenericOrNot");
  });

  it("still prefixes the brand when the product name does not contain it", () => {
    const meta = getComparisonMetadata(baseComparison);
    expect(meta.title).toBe("Pfizer Advil — Generic Alternative | GenericOrNot");
  });

  it("does not treat a brand that is merely a prefix of a longer word as present", () => {
    const meta = getComparisonMetadata({
      ...baseComparison,
      nameBrand: "Ad",
      nameBrandProductName: "Advil",
    });
    expect(meta.title).toBe("Ad Advil — Generic Alternative | GenericOrNot");
  });
});

// Product and brand names come from user submissions and land inside a
// <script type="application/ld+json"> element. JSON.stringify leaves "<"
// alone, so a name containing "</script>" would end the element early and
// the rest of the name would run as markup on every visitor's page.
describe("serializeJsonLd", () => {
  const hostile = { name: 'Advil</script><img src=x onerror="alert(1)">' };

  it("cannot be closed early by a submitted name", () => {
    expect(serializeJsonLd(hostile).toLowerCase()).not.toContain("</script");
  });

  it("cannot open an HTML comment inside the script element", () => {
    expect(serializeJsonLd({ name: "<!--" })).not.toContain("<!--");
  });

  it("parses back to exactly the original data", () => {
    expect(JSON.parse(serializeJsonLd(hostile))).toEqual({
      name: 'Advil</script><img src=x onerror="alert(1)">',
    });
  });
});

describe("getHubMetadata", () => {
  const hub = { slug: "general-mills-cheerios", name: "Cheerios", brand: "General Mills" };
  const alt = (brand: string, savings: number | null = null) => ({
    slug: `${brand.toLowerCase()}-vs-cheerios`,
    brand,
    productName: `${brand} Toasted Oats`,
    savings,
  });

  it("asks the shopper's question and names the store brands", () => {
    const meta = getHubMetadata(hub, [alt("Great Value", 40), alt("Kirkland Signature", 55)]);
    expect(meta.title).toBe(
      "Is store-brand General Mills Cheerios worth it? Great Value, Kirkland Signature | GenericOrNot"
    );
    expect(meta.description).toBe(
      "2 store-brand alternatives to General Mills Cheerios, saving up to 55%. See which ones shoppers say are worth it."
    );
    expect(meta.alternates?.canonical).toBe("https://genericornot.com/item/general-mills-cheerios");
  });

  it("lists at most three store brands, then '& more'", () => {
    const meta = getHubMetadata(hub, [alt("A"), alt("B"), alt("C"), alt("D")]);
    expect(meta.title).toContain("A, B, C & more |");
  });

  it("invites a first submission when there are no alternatives", () => {
    const meta = getHubMetadata(hub, []);
    expect(meta.title).toBe("Is store-brand General Mills Cheerios worth it? | GenericOrNot");
    expect(meta.description).toMatch(/know a store-brand alternative/i);
  });
});

describe("getHubJsonLd", () => {
  it("is an ItemList of the alternatives and never an aggregate rating", () => {
    const ld = getHubJsonLd(
      { slug: "general-mills-cheerios", name: "Cheerios", brand: "General Mills" },
      [{ slug: "gv-oats", brand: "Great Value", productName: "Great Value Toasted Oats", savings: 40 }]
    ) as Record<string, unknown>;

    expect(ld["@type"]).toBe("ItemList");
    expect(ld.numberOfItems).toBe(1);
    expect(ld.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        url: "https://genericornot.com/compare/gv-oats",
        name: "Great Value Toasted Oats",
      },
    ]);
    expect(JSON.stringify(ld)).not.toContain("aggregateRating");
  });
});
