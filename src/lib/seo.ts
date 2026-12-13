import type { Metadata } from "next";

interface ComparisonForSeo {
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  genericPrice?: number | null;
  nameBrandProductName: string;
  nameBrand: string;
  nameBrandPrice?: number | null;
  slug: string;
  verdict: string;
  confidenceScore: number;
  totalVotes: number;
  category?: { name: string; slug: string } | null;
}

interface CategoryForSeo {
  name: string;
  slug: string;
  icon?: string;
  description?: string | null;
  comparisonCount?: number;
}

const BASE_URL = "https://genericornot.com";

/**
 * "Prilosec" + "Prilosec OTC (Omeprazole 20mg)" should read as the product
 * name alone; the seed usually stores product names with the brand already in
 * them. Only a whole-word prefix counts, so brand "Ad" still prefixes "Advil".
 */
export function brandedName(brand: string, productName: string): string {
  const b = brand.trim();
  const p = productName.trim();
  const startsWithBrand =
    p.toLowerCase().startsWith(b.toLowerCase()) &&
    (p.length === b.length || /[\s(,-]/.test(p[b.length]));
  return b === "" || startsWithBrand ? p : `${b} ${p}`;
}

export function getComparisonMetadata(comparison: ComparisonForSeo): Metadata {
  const nameBrandFull = brandedName(comparison.nameBrand, comparison.nameBrandProductName);
  const genericFull = brandedName(comparison.genericBrand, comparison.genericProductName);
  const title = `${nameBrandFull} — Generic Alternative | GenericOrNot`;

  const question = `Is ${genericFull} (${comparison.genericStore}) the same quality as ${nameBrandFull}?`;

  // Only make a community claim when real votes back it. With no votes there is
  // nothing to report, so the description stays with the question alone.
  const description =
    comparison.totalVotes > 0
      ? `${question} Community verdict: ${formatVerdict(comparison.verdict)} with ${comparison.totalVotes} vote${comparison.totalVotes !== 1 ? "s" : ""}.`
      : `${question} Compare ingredients, price, and real-world reports.`;

  const url = `${BASE_URL}/compare/${comparison.slug}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      type: "article",
      siteName: "GenericOrNot",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
    alternates: {
      canonical: url,
    },
  };
}

export function getCategoryMetadata(category: CategoryForSeo): Metadata {
  const title = `${category.name} — Generic vs Name Brand Comparisons — GenericOrNot`;
  const description =
    category.description ??
    `Browse ${category.comparisonCount ?? "community"} comparisons for ${category.name} products. Find out which generic store brands are the same quality as name brands.`;
  const url = `${BASE_URL}/categories/${category.slug}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "GenericOrNot",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
    alternates: {
      canonical: url,
    },
  };
}

export function getComparisonJsonLd(comparison: ComparisonForSeo): object {
  const offers: object[] = [];

  if (comparison.genericPrice != null) {
    offers.push({
      "@type": "Offer",
      name: `${comparison.genericBrand} (Generic)`,
      price: comparison.genericPrice.toFixed(2),
      priceCurrency: "USD",
      seller: {
        "@type": "Organization",
        name: comparison.genericStore,
      },
    });
  }

  if (comparison.nameBrandPrice != null) {
    offers.push({
      "@type": "Offer",
      name: `${comparison.nameBrand} (Name Brand)`,
      price: comparison.nameBrandPrice.toFixed(2),
      priceCurrency: "USD",
      seller: {
        "@type": "Organization",
        name: comparison.nameBrand,
      },
    });
  }

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: comparison.nameBrandProductName,
    description: `Community comparison: ${brandedName(comparison.genericBrand, comparison.genericProductName)} vs ${brandedName(comparison.nameBrand, comparison.nameBrandProductName)}. Verdict: ${formatVerdict(comparison.verdict)}.`,
    url: `${BASE_URL}/compare/${comparison.slug}`,
    ...(comparison.category ? { category: comparison.category.name } : {}),
    offers,
    // Deliberately no aggregateRating. Votes here express equivalence to
    // another product, not a star rating of this one; publishing them as
    // AggregateRating would misrepresent them in search results.
  };
}

/**
 * Body for a <script type="application/ld+json"> element. JSON.stringify
 * leaves "<" alone, so a submitted product name containing "</script>" would
 * end the element and run the rest as markup. "<" is the same character
 * to any JSON parser, and the HTML tokenizer never sees a tag in it.
 */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function formatVerdict(verdict: string): string {
  switch (verdict) {
    case "SAME_QUALITY":
      return "Same Quality";
    case "CLOSE_ENOUGH":
      return "Close Enough";
    case "NOT_WORTH_IT":
      return "Not Worth It";
    case "MIXED":
      return "Mixed";
    default:
      return "Pending";
  }
}

interface HubForSeo {
  slug: string;
  name: string;
  brand: string;
}

interface AlternativeForSeo {
  slug: string;
  brand: string;
  productName: string;
  savings: number | null;
}

export function getHubMetadata(
  hub: HubForSeo,
  alternatives: ReadonlyArray<AlternativeForSeo>
): Metadata {
  const display = brandedName(hub.brand, hub.name);
  const storeBrands = [...new Set(alternatives.map((a) => a.brand))];
  const named =
    storeBrands.length > 3
      ? `${storeBrands.slice(0, 3).join(", ")} & more`
      : storeBrands.join(", ");
  const title = named
    ? `Is store-brand ${display} worth it? ${named} | GenericOrNot`
    : `Is store-brand ${display} worth it? | GenericOrNot`;

  const savings = alternatives.map((a) => a.savings).filter((s): s is number => s !== null);
  const best = savings.length ? Math.max(...savings) : null;
  const n = alternatives.length;
  const description =
    n === 0
      ? `Know a store-brand alternative to ${display}? Add it and tell shoppers whether it's worth it.`
      : `${n} store-brand alternative${n === 1 ? "" : "s"} to ${display}${
          best !== null && best > 0 ? `, saving up to ${best}%` : ""
        }. See which ones shoppers say are worth it.`;

  const url = `${BASE_URL}/item/${hub.slug}`;

  return {
    title,
    description,
    openGraph: { title, description, url, type: "website", siteName: "GenericOrNot" },
    twitter: { card: "summary", title, description },
    alternates: { canonical: url },
  };
}

/** An ItemList of alternatives. Never an aggregateRating — see CLAUDE.md. */
export function getHubJsonLd(
  hub: HubForSeo,
  alternatives: ReadonlyArray<AlternativeForSeo>
): object {
  const display = brandedName(hub.brand, hub.name);
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Store-brand alternatives to ${display}`,
    url: `${BASE_URL}/item/${hub.slug}`,
    numberOfItems: alternatives.length,
    itemListElement: alternatives.map((a, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${BASE_URL}/compare/${a.slug}`,
      name: brandedName(a.brand, a.productName),
    })),
  };
}
