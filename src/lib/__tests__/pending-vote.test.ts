import { describe, it, expect, beforeEach } from "vitest";
import {
  PENDING_VOTE_KEY,
  PENDING_VOTE_TTL_MS,
  savePendingVote,
  takePendingVote,
} from "../pending-vote";

describe("pending vote", () => {
  beforeEach(() => window.sessionStorage.clear());
  const storage = () => window.sessionStorage;

  it("round-trips a vote for the same comparison and clears it", () => {
    savePendingVote(storage(), { comparisonId: "a1", value: "SAME_QUALITY" }, 1000);
    expect(takePendingVote(storage(), "a1", 2000)).toBe("SAME_QUALITY");
    expect(storage().getItem(PENDING_VOTE_KEY)).toBeNull();
  });

  it("leaves a vote meant for another comparison in place", () => {
    savePendingVote(storage(), { comparisonId: "a1", value: "SAME_QUALITY" }, 1000);
    expect(takePendingVote(storage(), "a2", 2000)).toBeNull();
    expect(storage().getItem(PENDING_VOTE_KEY)).not.toBeNull();
  });

  it("discards an expired vote", () => {
    savePendingVote(storage(), { comparisonId: "a1", value: "CLOSE_ENOUGH" }, 0);
    expect(takePendingVote(storage(), "a1", PENDING_VOTE_TTL_MS + 1)).toBeNull();
    expect(storage().getItem(PENDING_VOTE_KEY)).toBeNull();
  });

  it("discards garbage", () => {
    storage().setItem(PENDING_VOTE_KEY, "{not json");
    expect(takePendingVote(storage(), "a1")).toBeNull();
    expect(storage().getItem(PENDING_VOTE_KEY)).toBeNull();
  });

  it("rejects an unknown vote value", () => {
    storage().setItem(
      PENDING_VOTE_KEY,
      JSON.stringify({ comparisonId: "a1", value: "DROP TABLE", at: Date.now() })
    );
    expect(takePendingVote(storage(), "a1")).toBeNull();
  });

  it("is a no-op without storage", () => {
    expect(savePendingVote(null, { comparisonId: "a1", value: "SAME_QUALITY" })).toBe(false);
    expect(takePendingVote(null, "a1")).toBeNull();
  });
});
