export type EvidenceConfidence = "CONFIRMED" | "COMMUNITY" | "UNVERIFIED";

/**
 * Decide the confidence tier a reader is actually shown.
 *
 * The stored tier is not trusted for display, for the same reason vote
 * counters are not: it can claim more than the data supports. "✓ Confirmed"
 * asserts that a claim has been verified, so it requires a citation the reader
 * can follow. Without one it is a community report, whatever the column says.
 *
 * This only ever downgrades. A link does not promote a community report into a
 * confirmed one — someone still has to check it.
 */
export function resolveEvidenceConfidence(entry: {
  confidence: string | null;
  url: string | null;
}): EvidenceConfidence {
  const stored = entry.confidence ?? "UNVERIFIED";

  if (stored === "CONFIRMED") {
    const hasCitation = (entry.url ?? "").trim().length > 0;
    return hasCitation ? "CONFIRMED" : "COMMUNITY";
  }

  if (stored === "COMMUNITY") return "COMMUNITY";
  return "UNVERIFIED";
}
