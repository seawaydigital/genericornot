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

export function getComparisonMetadata(comparison: ComparisonForSeo): Metadata {
  const title = `${comparison.nameBrand} ${comparison.nameBrandProductName} — Generic Alternative | GenericOrNot`;

  const question = `Is ${comparison.genericBrand} ${comparison.genericProductName} (${comparison.genericStore}) the same quality as ${comparison.nameBrand} ${comparison.nameBrandProductName}?`;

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
    description: `Community comparison: ${comparison.genericBrand} ${comparison.genericProductName} vs ${comparison.nameBrand} ${comparison.nameBrandProductName}. Verdict: ${formatVerdict(comparison.verdict)}.`,
    url: `${BASE_URL}/compare/${comparison.slug}`,
    ...(comparison.category ? { category: comparison.category.name } : {}),
    offers,
    // Deliberately no aggregateRating. Votes here express equivalence to
    // another product, not a star rating of this one; publishing them as
    // AggregateRating would misrepresent them in search results.
  };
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

