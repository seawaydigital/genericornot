import {
  computeSavings,
  computeVerdict,
  describeCommunityRead,
  tallyVotes,
  type CommunityRead,
  type VoteCounts,
  type VoteValue,
} from "./verdict";
import { resolveEquivalence, type EquivalenceBasis } from "./equivalence";

/**
 * Shaping BrandItem hubs for display. Pure — the pages fetch rows and pass
 * them in. Every number shown comes from real Vote rows via tallyVotes().
 */

/** Prisma Decimal, a plain number, or null. */
type Numeric = number | { toString(): string } | null;
const toNumber = (value: Numeric): number | null => (value == null ? null : Number(value));

export interface AlternativeRowInput {
  id: string;
  slug: string;
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  genericPrice: Numeric;
  nameBrand: string;
  nameBrandPrice: Numeric;
  equivalenceBasis: EquivalenceBasis;
  equivalenceSource: string | null;
  equivalenceSourceUrl: string | null;
  votes: ReadonlyArray<{ value: VoteValue }>;
}

export interface AlternativeView {
  id: string;
  slug: string;
  productName: string;
  brand: string;
  store: string;
  price: number | null;
  nameBrandPrice: number | null;
  savings: number | null;
  counts: VoteCounts;
  read: CommunityRead;
  fact: { headline: string; detail: string | null; sourceUrl: string | null } | null;
}

export function toAlternativeView(row: AlternativeRowInput): AlternativeView {
  const price = toNumber(row.genericPrice);
  const nameBrandPrice = toNumber(row.nameBrandPrice);
  const counts = tallyVotes(row.votes);

  // Grocery alternatives have no FDA rows; this reads the hand-asserted basis.
  const equivalence = resolveEquivalence(
    {
      nameBrand: row.nameBrand,
      activeIngredient: null,
      strength: null,
      dosageForm: null,
      isPrescription: null,
      equivalenceBasis: row.equivalenceBasis,
      equivalenceSource: row.equivalenceSource,
      equivalenceSourceUrl: row.equivalenceSourceUrl,
      clinicalCaution: null,
    },
    []
  );

  return {
    id: row.id,
    slug: row.slug,
    productName: row.genericProductName,
    brand: row.genericBrand,
    store: row.genericStore,
    price,
    nameBrandPrice,
    savings: computeSavings(price, nameBrandPrice),
    counts,
    read: describeCommunityRead(counts),
    fact:
      equivalence.basis === "UNVERIFIED"
        ? null
        : { headline: equivalence.headline, detail: equivalence.detail, sourceUrl: equivalence.sourceUrl },
  };
}

const VERDICT_RANK: Record<string, number> = {
  SAME_QUALITY: 0,
  CLOSE_ENOUGH: 1,
  MIXED: 2,
  NOT_WORTH_IT: 3,
  PENDING: 4,
};

const totalOf = (c: VoteCounts) => c.sameQuality + c.closeEnough + c.notWorthIt;

/** Best-rated first, then most-rated, then biggest savings. Returns a copy. */
export function rankAlternatives<T extends Pick<AlternativeView, "counts" | "savings">>(
  alternatives: ReadonlyArray<T>
): T[] {
  return [...alternatives].sort((a, b) => {
    const byVerdict =
      VERDICT_RANK[computeVerdict(a.counts).verdict] - VERDICT_RANK[computeVerdict(b.counts).verdict];
    if (byVerdict !== 0) return byVerdict;
    const byVotes = totalOf(b.counts) - totalOf(a.counts);
    if (byVotes !== 0) return byVotes;
    return (b.savings ?? -Infinity) - (a.savings ?? -Infinity);
  });
}

export interface HubRowInput {
  slug: string;
  name: string;
  brand: string;
  category: { icon: string } | null;
  alternatives: ReadonlyArray<AlternativeRowInput>;
}

export interface HubCardData {
  slug: string;
  name: string;
  brand: string;
  categoryIcon: string;
  alternativeCount: number;
  bestSavings: number | null;
  totalVotes: number;
  topAlternative: { brand: string; read: CommunityRead } | null;
}

const maxOrNull = (values: Array<number | null>): number | null => {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? Math.max(...present) : null;
};

export function summarizeHub(hub: HubRowInput): HubCardData {
  const ranked = rankAlternatives(hub.alternatives.map(toAlternativeView));
  const top = ranked[0];
  return {
    slug: hub.slug,
    name: hub.name,
    brand: hub.brand,
    categoryIcon: hub.category?.icon ?? "\u{1F4E6}",
    alternativeCount: ranked.length,
    bestSavings: maxOrNull(ranked.map((a) => a.savings)),
    totalVotes: ranked.reduce((n, a) => n + totalOf(a.counts), 0),
    topAlternative: top ? { brand: top.brand, read: top.read } : null,
  };
}

export interface SearchRowForCollapse {
  id: string;
  slug: string;
  genericPrice: number | null;
  nameBrandPrice: number | null;
  category?: { icon: string } | null;
  brandItemSlug?: string | null;
  brandItemName?: string | null;
  brandItemBrand?: string | null;
}

export type CollapsedResult<T> =
  | { kind: "pair"; row: T }
  | {
      kind: "hub";
      slug: string;
      name: string;
      brand: string;
      categoryIcon: string;
      alternativeCount: number;
      bestSavings: number | null;
    };

/**
 * Search ranks individual pairs; a shopper wants one card per brand item.
 * The hub takes the position of its best-ranked match.
 */
export function collapseToHubs<T extends SearchRowForCollapse>(rows: ReadonlyArray<T>): CollapsedResult<T>[] {
  const out: CollapsedResult<T>[] = [];
  const hubIndex = new Map<string, number>();

  for (const row of rows) {
    const savings = computeSavings(row.genericPrice, row.nameBrandPrice);
    if (!row.brandItemSlug) {
      out.push({ kind: "pair", row });
      continue;
    }
    const existing = hubIndex.get(row.brandItemSlug);
    if (existing === undefined) {
      hubIndex.set(row.brandItemSlug, out.length);
      out.push({
        kind: "hub",
        slug: row.brandItemSlug,
        name: row.brandItemName ?? "",
        brand: row.brandItemBrand ?? "",
        categoryIcon: row.category?.icon ?? "\u{1F4E6}",
        alternativeCount: 1,
        bestSavings: savings,
      });
      continue;
    }
    const hub = out[existing];
    if (hub.kind === "hub") {
      hub.alternativeCount++;
      hub.bestSavings = maxOrNull([hub.bestSavings, savings]);
    }
  }
  return out;
}
