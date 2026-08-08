import { describe, it, expect } from "vitest";
import {
  planDrugPage,
  genericDisplayName,
  buildComparisonRecord,
} from "../drug-page";

function row(overrides: Record<string, unknown> = {}) {
  return {
    activeIngredient: "ATORVASTATIN CALCIUM",
    strength: "10MG",
    dosageForm: "TABLET",
    route: "ORAL",
    teCode: "AB",
    abRating: "AB",
    rld: false,
    applicant: "TEVA",
    tradeName: null as string | null,
    marketingStatus: "Prescription",
    ...overrides,
  };
}

const brandRow = row({ rld: true, tradeName: "LIPITOR", applicant: "PFIZER", teCode: null, abRating: null });

describe("genericDisplayName", () => {
  it("drops the salt form people don't search for", () => {
    expect(genericDisplayName("ATORVASTATIN CALCIUM")).toBe("atorvastatin");
    expect(genericDisplayName("LEVOTHYROXINE SODIUM")).toBe("levothyroxine");
    expect(genericDisplayName("SERTRALINE HYDROCHLORIDE")).toBe("sertraline");
  });

  it("leaves a bare ingredient name alone", () => {
    expect(genericDisplayName("IBUPROFEN")).toBe("ibuprofen");
    expect(genericDisplayName("METFORMIN")).toBe("metformin");
  });

  it("keeps both halves of a combination drug", () => {
    expect(genericDisplayName("AMLODIPINE BESYLATE; ATORVASTATIN CALCIUM")).toBe(
      "amlodipine and atorvastatin"
    );
  });
});

describe("planDrugPage", () => {
  it("pairs the brand with its AB-rated generics", () => {
    const plan = planDrugPage([brandRow, row(), row({ applicant: "APOTEX", strength: "20MG" })]);

    expect(plan).not.toBeNull();
    expect(plan!.brandName).toBe("Lipitor");
    expect(plan!.genericName).toBe("atorvastatin");
    expect(plan!.activeIngredient).toBe("ATORVASTATIN CALCIUM");
  });

  it("builds a slug matching how people phrase the question", () => {
    const plan = planDrugPage([brandRow, row()]);
    expect(plan!.slug).toBe("lipitor-vs-atorvastatin");
  });

  it("collects every strength and manufacturer as page content", () => {
    const plan = planDrugPage([
      brandRow,
      row({ strength: "10MG", applicant: "TEVA" }),
      row({ strength: "20MG", applicant: "APOTEX" }),
      row({ strength: "10MG", applicant: "TEVA" }),
    ]);

    expect(plan!.strengths).toEqual(["10MG", "20MG"]);
    expect(plan!.applicants).toEqual(["APOTEX", "TEVA"]);
  });

  // The whole point of generating from data is that we only publish a page
  // where the question actually has an answer. These two guards are what keep
  // the generated set from becoming thin content.
  it("declines to build a page when no brand exists to compare against", () => {
    expect(planDrugPage([row(), row({ applicant: "APOTEX" })])).toBeNull();
  });

  it("declines to build a page when no generic has been rated equivalent", () => {
    expect(planDrugPage([brandRow])).toBeNull();
    expect(planDrugPage([brandRow, row({ abRating: null, teCode: null })])).toBeNull();
  });

  it("ignores discontinued products when deciding a generic is available", () => {
    const plan = planDrugPage([
      brandRow,
      row({ marketingStatus: "Discontinued" }),
    ]);
    expect(plan).toBeNull();
  });

  it("marks prescription status from the brand's marketing status", () => {
    const rxPlan = planDrugPage([brandRow, row()]);
    expect(rxPlan!.isPrescription).toBe(true);

    const otcPlan = planDrugPage([
      row({ rld: true, tradeName: "ADVIL", applicant: "PFIZER", marketingStatus: "OTC", activeIngredient: "IBUPROFEN", teCode: null, abRating: null }),
      row({ activeIngredient: "IBUPROFEN", marketingStatus: "OTC" }),
    ]);
    expect(otcPlan!.isPrescription).toBe(false);
  });

  it("picks a brand deterministically when several trade names share a molecule", () => {
    const rows = [
      row({ rld: true, tradeName: "ZOCOR", applicant: "MERCK", teCode: null, abRating: null }),
      brandRow,
      row(),
    ];
    const forwards = planDrugPage(rows);
    const backwards = planDrugPage([...rows].reverse());

    expect(forwards!.brandName).toBe(backwards!.brandName);
  });

  it("returns null for an empty row set", () => {
    expect(planDrugPage([])).toBeNull();
  });
});

describe("buildComparisonRecord", () => {
  const plan = planDrugPage([brandRow, row(), row({ applicant: "APOTEX", strength: "20MG" })])!;

  it("names both sides the way a reader would search for them", () => {
    const record = buildComparisonRecord(plan, "cat-health");

    expect(record.nameBrand).toBe("Lipitor");
    expect(record.genericProductName).toBe("atorvastatin");
    expect(record.slug).toBe("lipitor-vs-atorvastatin");
    expect(record.categoryId).toBe("cat-health");
  });

  it("carries the join key back to the FDA rows", () => {
    const record = buildComparisonRecord(plan, "cat-health");
    expect(record.activeIngredient).toBe("ATORVASTATIN CALCIUM");
  });

  // The stored basis is only a sort key, but it must be right: listing pages
  // filter on it, so a wrong value hides a page that has a real answer.
  it("records the sort-key basis as regulator-verified", () => {
    const record = buildComparisonRecord(plan, "cat-health");
    expect(record.equivalenceBasis).toBe("REGULATORY_BIOEQUIVALENT");
  });

  it("publishes generated pages, since their answer is already sourced", () => {
    const record = buildComparisonRecord(plan, "cat-health");
    expect(record.status).toBe("APPROVED");
  });

  it("starts with no votes and no verdict", () => {
    const record = buildComparisonRecord(plan, "cat-health");

    expect(record.totalVotes).toBe(0);
    expect(record.verdict).toBe("PENDING");
    expect(record.confidenceScore).toBe(0);
  });

  it("attaches a clinical caution for a narrow therapeutic index drug", () => {
    const ntiPlan = planDrugPage([
      row({
        rld: true,
        tradeName: "SYNTHROID",
        applicant: "ABBVIE",
        activeIngredient: "LEVOTHYROXINE SODIUM",
        teCode: null,
        abRating: null,
      }),
      row({ activeIngredient: "LEVOTHYROXINE SODIUM", applicant: "MYLAN" }),
    ])!;

    const record = buildComparisonRecord(ntiPlan, "cat-health");
    expect(record.clinicalCaution).toMatch(/narrow therapeutic index/i);
  });

  it("leaves the caution empty for an ordinary drug", () => {
    const record = buildComparisonRecord(plan, "cat-health");
    expect(record.clinicalCaution).toBeNull();
  });
});
