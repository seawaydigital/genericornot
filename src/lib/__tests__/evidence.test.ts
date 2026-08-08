import { describe, it, expect } from "vitest";
import { resolveEvidenceConfidence } from "../evidence";

describe("resolveEvidenceConfidence", () => {
  it("keeps CONFIRMED when there is a source to check", () => {
    expect(
      resolveEvidenceConfidence({
        confidence: "CONFIRMED",
        url: "https://www.accessdata.fda.gov/scripts/cder/ob/index.cfm",
      })
    ).toBe("CONFIRMED");
  });

  // "✓ Confirmed" is a verification claim. Without a citation there is nothing
  // for a reader to check, so it is a community report however it was stored.
  it("downgrades CONFIRMED to COMMUNITY when nothing is cited", () => {
    expect(resolveEvidenceConfidence({ confidence: "CONFIRMED", url: null })).toBe(
      "COMMUNITY"
    );
  });

  it("treats a blank url as no citation", () => {
    expect(resolveEvidenceConfidence({ confidence: "CONFIRMED", url: "   " })).toBe(
      "COMMUNITY"
    );
  });

  it("leaves COMMUNITY alone", () => {
    expect(resolveEvidenceConfidence({ confidence: "COMMUNITY", url: null })).toBe(
      "COMMUNITY"
    );
  });

  it("leaves UNVERIFIED alone", () => {
    expect(resolveEvidenceConfidence({ confidence: "UNVERIFIED", url: null })).toBe(
      "UNVERIFIED"
    );
  });

  it("does not promote COMMUNITY just because a link is present", () => {
    expect(
      resolveEvidenceConfidence({ confidence: "COMMUNITY", url: "https://example.com" })
    ).toBe("COMMUNITY");
  });

  it("defaults a missing confidence to UNVERIFIED", () => {
    expect(resolveEvidenceConfidence({ confidence: null, url: null })).toBe(
      "UNVERIFIED"
    );
  });
});
