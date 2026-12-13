import { describe, it, expect } from "vitest";
import { resolveEquivalence, narrowTherapeuticIndexCaution } from "../equivalence";

function comparison(overrides: Record<string, unknown> = {}) {
  return {
    nameBrand: "Lipitor",
    activeIngredient: null,
    strength: null,
    dosageForm: null,
    isPrescription: null,
    equivalenceBasis: "UNVERIFIED" as const,
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    clinicalCaution: null,
    ...overrides,
  };
}

function fdaRow(overrides: Record<string, unknown> = {}) {
  return {
    abRating: "AB",
    teCode: "AB",
    applicant: "TEVA",
    strength: "10MG",
    dosageForm: "TABLET",
    rld: false,
    tradeName: null,
    marketingStatus: "Prescription",
    ...overrides,
  };
}

describe("resolveEquivalence", () => {
  it("reports UNVERIFIED when nothing is sourced", () => {
    const result = resolveEquivalence(comparison(), []);
    expect(result.basis).toBe("UNVERIFIED");
  });

  it("uses FDA AB ratings when matching generic rows exist", () => {
    const result = resolveEquivalence(
      comparison({ activeIngredient: "ATORVASTATIN CALCIUM", isPrescription: true }),
      [fdaRow(), fdaRow({ applicant: "APOTEX", strength: "20MG" })]
    );

    expect(result.basis).toBe("REGULATORY_BIOEQUIVALENT");
    expect(result.sourceUrl).toContain("fda.gov");
  });

  it("attributes the bioequivalence claim to the FDA rather than recommending a switch", () => {
    const result = resolveEquivalence(
      comparison({ activeIngredient: "ATORVASTATIN CALCIUM", isPrescription: true }),
      [fdaRow()]
    );

    expect(result.headline).toMatch(/FDA/);
    // Never tell a reader a medication change is safe — that is a clinician's call.
    expect(result.headline.toLowerCase()).not.toContain("safe");
    expect(result.headline.toLowerCase()).not.toContain("you can switch");
  });

  it("names the manufacturers actually making the generic", () => {
    const result = resolveEquivalence(
      comparison({ activeIngredient: "ATORVASTATIN CALCIUM", isPrescription: true }),
      [fdaRow({ applicant: "TEVA" }), fdaRow({ applicant: "APOTEX", strength: "20MG" })]
    );

    expect(result.detail).toContain("TEVA");
    expect(result.detail).toContain("APOTEX");
  });

  it("ignores the brand's own row when deciding there is a generic", () => {
    // Only the Reference Listed Drug is present — the brand itself. There is no
    // generic yet, so nothing has been rated equivalent to anything.
    const result = resolveEquivalence(
      comparison({ activeIngredient: "ATORVASTATIN CALCIUM", isPrescription: true }),
      [fdaRow({ rld: true, tradeName: "LIPITOR", applicant: "PFIZER" })]
    );

    expect(result.basis).not.toBe("REGULATORY_BIOEQUIVALENT");
  });

  it("does not claim bioequivalence for rows that carry no AB rating", () => {
    const result = resolveEquivalence(
      comparison({ activeIngredient: "SOMETHING", isPrescription: true }),
      [fdaRow({ abRating: null, teCode: "BX" })]
    );

    expect(result.basis).not.toBe("REGULATORY_BIOEQUIVALENT");
  });

  it("falls back to a formulation match for OTC drugs absent from the Orange Book", () => {
    const result = resolveEquivalence(
      comparison({
        activeIngredient: "Ibuprofen",
        strength: "200mg",
        dosageForm: "tablet",
        isPrescription: false,
      }),
      []
    );

    expect(result.basis).toBe("IDENTICAL_FORMULATION");
    expect(result.detail).toContain("200mg");
  });

  it("does not infer a formulation match without a strength", () => {
    const result = resolveEquivalence(
      comparison({ activeIngredient: "Ibuprofen", strength: null }),
      []
    );

    expect(result.basis).toBe("UNVERIFIED");
  });

  it("honours a manually asserted SPEC_MATCH", () => {
    const result = resolveEquivalence(
      comparison({
        equivalenceBasis: "SPEC_MATCH",
        equivalenceSource: "Both rated MERV 8",
        equivalenceSourceUrl: "https://example.com/spec",
      }),
      []
    );

    expect(result.basis).toBe("SPEC_MATCH");
    expect(result.detail).toBe("Both rated MERV 8");
    expect(result.sourceUrl).toBe("https://example.com/spec");
  });

  it("honours a manually asserted DIFFERS over an inferred formulation match", () => {
    const result = resolveEquivalence(
      comparison({
        equivalenceBasis: "DIFFERS",
        equivalenceSource: "Real maple syrup vs corn-syrup table syrup",
        activeIngredient: "Ibuprofen",
        strength: "200mg",
      }),
      []
    );

    expect(result.basis).toBe("DIFFERS");
  });

  it("cautions on narrow therapeutic index drugs even when AB-rated", () => {
    // Levothyroxine is AB-rated and among the most-prescribed drugs in the US,
    // yet switching manufacturers is clinically contested. An AB rating alone
    // must not read as the end of the discussion.
    const result = resolveEquivalence(
      comparison({
        nameBrand: "Synthroid",
        activeIngredient: "LEVOTHYROXINE SODIUM",
        isPrescription: true,
      }),
      [fdaRow({ applicant: "MYLAN", strength: "50MCG" })]
    );

    expect(result.basis).toBe("REGULATORY_BIOEQUIVALENT");
    expect(result.caution).toMatch(/narrow therapeutic index/i);
    expect(result.caution).toMatch(/pharmacist/i);
  });

  it("carries no caution for an ordinary drug", () => {
    const result = resolveEquivalence(
      comparison({ activeIngredient: "ATORVASTATIN CALCIUM", isPrescription: true }),
      [fdaRow()]
    );

    expect(result.caution).toBeNull();
  });

  it("prefers a hand-written caution over the derived one", () => {
    const result = resolveEquivalence(
      comparison({
        activeIngredient: "WARFARIN SODIUM",
        clinicalCaution: "Requires INR monitoring after any change.",
      }),
      [fdaRow()]
    );

    expect(result.caution).toBe("Requires INR monitoring after any change.");
  });

  it("lets FDA data outrank a stale manual assertion", () => {
    const result = resolveEquivalence(
      comparison({
        activeIngredient: "ATORVASTATIN CALCIUM",
        isPrescription: true,
        equivalenceBasis: "IDENTICAL_FORMULATION",
      }),
      [fdaRow()]
    );

    expect(result.basis).toBe("REGULATORY_BIOEQUIVALENT");
  });
});

describe("narrowTherapeuticIndexCaution", () => {
  it("returns null when there is no active ingredient", () => {
    expect(narrowTherapeuticIndexCaution(null)).toBeNull();
  });

  it("returns null for a drug with a wide therapeutic index", () => {
    expect(narrowTherapeuticIndexCaution("IBUPROFEN")).toBeNull();
  });

  it.each([
    "LEVOTHYROXINE SODIUM",
    "WARFARIN SODIUM",
    "DIGOXIN",
    "LITHIUM CARBONATE",
    "PHENYTOIN SODIUM",
    "TACROLIMUS",
  ])("flags %s", (ingredient) => {
    expect(narrowTherapeuticIndexCaution(ingredient)).toMatch(
      /narrow therapeutic index/i
    );
  });

  it("matches regardless of salt form or casing", () => {
    // FDA strings carry salt forms the comparison's own field may omit.
    expect(narrowTherapeuticIndexCaution("levothyroxine")).not.toBeNull();
    expect(narrowTherapeuticIndexCaution("LEVOTHYROXINE SODIUM")).not.toBeNull();
  });

  it("never tells the reader a switch is safe", () => {
    const caution = narrowTherapeuticIndexCaution("WARFARIN SODIUM") ?? "";
    expect(caution.toLowerCase()).not.toContain("safe to switch");
  });
});
