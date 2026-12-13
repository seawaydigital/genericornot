import { describe, it, expect } from "vitest";
import { formatCommunityRead, VOTE_LABELS } from "../vote-labels";

describe("VOTE_LABELS", () => {
  it("uses shopper wording for grocery", () => {
    expect(VOTE_LABELS.grocery).toEqual({
      SAME_QUALITY: "Worth it",
      CLOSE_ENOUGH: "Close enough",
      NOT_WORTH_IT: "Stick with brand",
    });
  });

  it("keeps experience wording for pharma", () => {
    expect(VOTE_LABELS.pharma.SAME_QUALITY).toBe("Worked the same");
  });
});

describe("formatCommunityRead", () => {
  it("invites the first rating", () => {
    expect(formatCommunityRead({ kind: "none", total: 0 })).toBe("No ratings yet — be the first");
  });

  it("formats an early read", () => {
    expect(
      formatCommunityRead({ kind: "early", total: 4, top: "SAME_QUALITY", topCount: 3 })
    ).toBe("Early read: 3 of 4 say worth it");
  });

  it("formats a split", () => {
    expect(formatCommunityRead({ kind: "early", total: 2, top: null, topCount: 1 })).toBe(
      "Early read: split (2 ratings)"
    );
  });

  it("formats a verdict", () => {
    expect(formatCommunityRead({ kind: "verdict", total: 12, verdict: "NOT_WORTH_IT" })).toBe(
      "Stick with brand · 12 ratings"
    );
    expect(formatCommunityRead({ kind: "verdict", total: 6, verdict: "MIXED" })).toBe(
      "Mixed reviews · 6 ratings"
    );
  });
});
