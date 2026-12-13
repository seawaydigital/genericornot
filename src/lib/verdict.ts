export interface VoteCounts {
  sameQuality: number;
  closeEnough: number;
  notWorthIt: number;
}

export type VoteValue = "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT";

/**
 * Tally real Vote rows into per-category counts.
 *
 * This is the only supported way to derive vote counts. Counts must never be
 * synthesised from a verdict or written from any source other than actual
 * Vote rows — doing so presents fabricated consensus to users and to Google.
 */
export function tallyVotes(votes: ReadonlyArray<{ value: VoteValue }>): VoteCounts {
  const counts: VoteCounts = { sameQuality: 0, closeEnough: 0, notWorthIt: 0 };

  for (const vote of votes) {
    if (vote.value === "SAME_QUALITY") counts.sameQuality++;
    else if (vote.value === "CLOSE_ENOUGH") counts.closeEnough++;
    else if (vote.value === "NOT_WORTH_IT") counts.notWorthIt++;
  }

  return counts;
}

export interface VerdictResult {
  verdict: "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" | "MIXED" | "PENDING";
  confidenceScore: number;
  totalVotes: number;
}

export function computeVerdict(votes: VoteCounts): VerdictResult {
  const totalVotes = votes.sameQuality + votes.closeEnough + votes.notWorthIt;

  if (totalVotes < 5) {
    return { verdict: "PENDING", confidenceScore: 0, totalVotes };
  }

  const percentages = {
    sameQuality: (votes.sameQuality / totalVotes) * 100,
    closeEnough: (votes.closeEnough / totalVotes) * 100,
    notWorthIt: (votes.notWorthIt / totalVotes) * 100,
  };

  const topPercent = Math.max(percentages.sameQuality, percentages.closeEnough, percentages.notWorthIt);

  let verdict: VerdictResult["verdict"];
  if (topPercent <= 40) {
    verdict = "MIXED";
  } else if (percentages.sameQuality === topPercent) {
    verdict = "SAME_QUALITY";
  } else if (percentages.closeEnough === topPercent) {
    verdict = "CLOSE_ENOUGH";
  } else {
    verdict = "NOT_WORTH_IT";
  }

  const confidenceScore = Math.round(Math.min(100, totalVotes * 2) * (topPercent / 100));

  return { verdict, confidenceScore, totalVotes };
}

export function computeSavings(
  genericPrice: number | null,
  nameBrandPrice: number | null
): number | null {
  if (genericPrice == null || nameBrandPrice == null || nameBrandPrice === 0) {
    return null;
  }
  return Math.round(((nameBrandPrice - genericPrice) / nameBrandPrice) * 100);
}

/**
 * What the community has said so far, in a form the UI can phrase honestly.
 *
 * Below five votes there is no verdict, but there is still something true to
 * report ("2 of 3 say worth it"). Every number here comes from real Vote rows.
 */
export type CommunityRead =
  | { kind: "none"; total: 0 }
  | { kind: "early"; total: number; top: VoteValue | null; topCount: number }
  | { kind: "verdict"; total: number; verdict: VerdictResult["verdict"] };

export function describeCommunityRead(counts: VoteCounts): CommunityRead {
  const total = counts.sameQuality + counts.closeEnough + counts.notWorthIt;
  if (total === 0) return { kind: "none", total: 0 };

  if (total < 5) {
    const entries: Array<[VoteValue, number]> = [
      ["SAME_QUALITY", counts.sameQuality],
      ["CLOSE_ENOUGH", counts.closeEnough],
      ["NOT_WORTH_IT", counts.notWorthIt],
    ];
    const topCount = Math.max(...entries.map(([, n]) => n));
    const leaders = entries.filter(([, n]) => n === topCount);
    return { kind: "early", total, topCount, top: leaders.length === 1 ? leaders[0][0] : null };
  }

  return { kind: "verdict", total, verdict: computeVerdict(counts).verdict };
}
