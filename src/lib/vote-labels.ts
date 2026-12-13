import type { CommunityRead, VerdictResult, VoteValue } from "./verdict";

/**
 * Grocery asks a shopper's question ("is it worth it?"); pharma asks about
 * experience, because whether a drug is equivalent is answered by FDA data.
 * Stored VoteValues are the same for both.
 */
export type VoteVariant = "grocery" | "pharma";

export const VOTE_LABELS: Record<VoteVariant, Record<VoteValue, string>> = {
  grocery: {
    SAME_QUALITY: "Worth it",
    CLOSE_ENOUGH: "Close enough",
    NOT_WORTH_IT: "Stick with brand",
  },
  pharma: {
    SAME_QUALITY: "Worked the same",
    CLOSE_ENOUGH: "Close enough",
    NOT_WORTH_IT: "Noticed a difference",
  },
};

export const VERDICT_LABELS: Record<VerdictResult["verdict"], string> = {
  SAME_QUALITY: "Worth it",
  CLOSE_ENOUGH: "Close enough",
  NOT_WORTH_IT: "Stick with brand",
  MIXED: "Mixed reviews",
  PENDING: "Not enough ratings",
};

const plural = (n: number) => `${n} rating${n === 1 ? "" : "s"}`;

export function formatCommunityRead(read: CommunityRead, variant: VoteVariant = "grocery"): string {
  if (read.kind === "none") return "No ratings yet — be the first";
  if (read.kind === "early") {
    if (read.top === null) return `Early read: split (${plural(read.total)})`;
    const label = VOTE_LABELS[variant][read.top].toLowerCase();
    return `Early read: ${read.topCount} of ${read.total} say ${label}`;
  }
  return `${VERDICT_LABELS[read.verdict]} · ${plural(read.total)}`;
}
