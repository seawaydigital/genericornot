import { computeVerdict, tallyVotes } from "./verdict";
import { resolveEvidenceConfidence } from "./evidence";

/**
 * Categories that stay published through the fact-first transition.
 *
 * Everything else is unpublished until it has a sourced equivalence basis,
 * rather than sitting on the site with an unanswerable verdict.
 */
export const PHARMA_CATEGORY_SLUGS = ["health-otc"] as const;

type VoteValue = "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT";

export interface ComparisonForIntegrity {
  id: string;
  status: string;
  verdict: string;
  confidenceScore: number;
  totalVotes: number;
  category: { slug: string } | null;
  votes: ReadonlyArray<{ value: VoteValue }>;
  evidence?: ReadonlyArray<{
    id: string;
    confidence: string | null;
    url: string | null;
  }>;
}

export interface EvidenceDowngrade {
  id: string;
  confidence: string;
}

export interface CounterReset {
  id: string;
  verdict: string;
  confidenceScore: number;
  totalVotes: number;
}

export interface IntegrityPlan {
  counterResets: CounterReset[];
  unpublishIds: string[];
  evidenceDowngrades: EvidenceDowngrade[];
}

/**
 * Work out what must change to bring stored data back in line with reality.
 *
 * Two independent corrections:
 *  - counterResets: denormalised verdict/confidence/totalVotes recomputed from
 *    actual Vote rows. Comparisons already consistent are left out entirely.
 *  - unpublishIds: currently-approved comparisons outside the pharma
 *    categories, which have no sourced equivalence basis yet.
 *
 * Pure — takes rows, returns a plan. The caller decides whether to apply it.
 */
export function planIntegrityFix(
  comparisons: ReadonlyArray<ComparisonForIntegrity>
): IntegrityPlan {
  const counterResets: CounterReset[] = [];
  const unpublishIds: string[] = [];
  const evidenceDowngrades: EvidenceDowngrade[] = [];

  const pharmaSlugs = new Set<string>(PHARMA_CATEGORY_SLUGS);

  for (const comparison of comparisons) {
    const truth = computeVerdict(tallyVotes(comparison.votes));

    const drifted =
      comparison.verdict !== truth.verdict ||
      comparison.confidenceScore !== truth.confidenceScore ||
      comparison.totalVotes !== truth.totalVotes;

    if (drifted) {
      counterResets.push({
        id: comparison.id,
        verdict: truth.verdict,
        confidenceScore: truth.confidenceScore,
        totalVotes: truth.totalVotes,
      });
    }

    const isPharma = comparison.category
      ? pharmaSlugs.has(comparison.category.slug)
      : false;

    if (comparison.status === "APPROVED" && !isPharma) {
      unpublishIds.push(comparison.id);
    }

    // Display already refuses to show an uncited "Confirmed" badge, but the
    // stored tier should be corrected too, so exports, admin views, and future
    // queries do not repeat a claim nothing backs.
    for (const entry of comparison.evidence ?? []) {
      const honest = resolveEvidenceConfidence(entry);
      if (honest !== entry.confidence) {
        evidenceDowngrades.push({ id: entry.id, confidence: honest });
      }
    }
  }

  return { counterResets, unpublishIds, evidenceDowngrades };
}
