/**
 * Turn a molecule's FDA Orange Book rows into a publishable comparison page.
 *
 * A page is one brand<->molecule pair ("is atorvastatin the same as Lipitor"),
 * because that is the question people actually search. Every strength, form,
 * and manufacturer for that molecule becomes content *within* the page rather
 * than a page of its own — which is both how readers want it and what keeps
 * the generated set from reading as near-duplicate thin content.
 */

import { narrowTherapeuticIndexCaution } from "./equivalence";

export interface FdaRowForPlan {
  activeIngredient: string;
  strength: string;
  dosageForm: string;
  route: string;
  teCode: string | null;
  abRating: string | null;
  rld: boolean;
  applicant: string;
  tradeName: string | null;
  marketingStatus: string;
}

export interface DrugPagePlan {
  slug: string;
  brandName: string;
  genericName: string;
  /** The raw FDA ingredient string — the join key back to FdaDrug rows. */
  activeIngredient: string;
  isPrescription: boolean;
  strengths: string[];
  dosageForms: string[];
  applicants: string[];
}

/**
 * Salt and ester forms that appear in FDA ingredient names but not in how
 * anyone refers to or searches for the drug. "ATORVASTATIN CALCIUM" is what
 * the Orange Book calls it; "atorvastatin" is what the prescription says.
 */
const SALT_FORMS = [
  "HYDROCHLORIDE",
  "HYDROBROMIDE",
  "SODIUM",
  "POTASSIUM",
  "CALCIUM",
  "MAGNESIUM",
  "CARBONATE",
  "BESYLATE",
  "MESYLATE",
  "MALEATE",
  "TARTRATE",
  "BITARTRATE",
  "CITRATE",
  "ACETATE",
  "FUMARATE",
  "SUCCINATE",
  "PHOSPHATE",
  "SULFATE",
  "BROMIDE",
  "CHLORIDE",
  "NITRATE",
  "HCL",
];

function stripSaltForm(ingredient: string): string {
  const words = ingredient.trim().split(/\s+/);

  // Only ever drop trailing salt words, so "SODIUM CHLORIDE" — where the salt
  // IS the drug — keeps at least its first word.
  while (words.length > 1 && SALT_FORMS.includes(words[words.length - 1].toUpperCase())) {
    words.pop();
  }

  return words.join(" ").toLowerCase();
}

/**
 * How the generic should be named in prose and in the URL.
 *
 * Combination products keep both actives, joined the way a person would say
 * them: "amlodipine and atorvastatin".
 */
export function genericDisplayName(activeIngredient: string): string {
  return activeIngredient
    .split(";")
    .map((part) => stripSaltForm(part))
    .filter(Boolean)
    .join(" and ");
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function sortedUnique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function isMarketed(row: FdaRowForPlan): boolean {
  return row.marketingStatus !== "Discontinued";
}

export function planDrugPage(
  rows: ReadonlyArray<FdaRowForPlan>
): DrugPagePlan | null {
  if (rows.length === 0) return null;

  const marketed = rows.filter(isMarketed);

  // The brand side: a Reference Listed Drug carrying a trade name. Sorted so
  // that a molecule with several brands resolves to the same one every run —
  // page slugs must be stable across monthly refreshes.
  const brandRows = marketed
    .filter((row) => row.rld && row.tradeName)
    .sort((a, b) => (a.tradeName ?? "").localeCompare(b.tradeName ?? ""));

  const brand = brandRows[0];
  if (!brand) return null;

  // The generic side: anything AB-rated that isn't the brand itself. Without
  // one there is no equivalence question to answer, so there is no page.
  const generics = marketed.filter((row) => !row.rld && row.abRating);
  if (generics.length === 0) return null;

  const genericName = genericDisplayName(brand.activeIngredient);
  const brandName = titleCase(brand.tradeName!);

  return {
    slug: `${slugify(brandName)}-vs-${slugify(genericName)}`,
    brandName,
    genericName,
    activeIngredient: brand.activeIngredient,
    isPrescription: brand.marketingStatus !== "OTC",
    strengths: sortedUnique(generics.map((row) => row.strength)),
    dosageForms: sortedUnique(generics.map((row) => row.dosageForm)),
    applicants: sortedUnique(generics.map((row) => row.applicant)),
  };
}

export interface GeneratedComparison {
  slug: string;
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  nameBrandProductName: string;
  nameBrand: string;
  categoryId: string;
  activeIngredient: string;
  strength: string | null;
  dosageForm: string | null;
  isPrescription: boolean;
  equivalenceBasis: string;
  equivalenceSource: string;
  equivalenceSourceUrl: string;
  equivalenceCheckedAt: Date;
  clinicalCaution: string | null;
  status: string;
  verdict: string;
  confidenceScore: number;
  totalVotes: number;
}

const ORANGE_BOOK_URL =
  "https://www.accessdata.fda.gov/scripts/cder/ob/index.cfm";

/**
 * Turn a page plan into the row to write.
 *
 * Generated pages publish immediately: their answer is already sourced from
 * the Orange Book, so there is nothing for a human to approve. They start with
 * no votes — the experience layer fills in later, or never, and the page is
 * worth reading either way.
 *
 * equivalenceBasis is written here as the sort key that listing pages filter
 * and order on. What a reader is shown is still resolved live from FdaDrug
 * rows by resolveEquivalence().
 */
export function buildComparisonRecord(
  plan: DrugPagePlan,
  categoryId: string
): GeneratedComparison {
  return {
    slug: plan.slug,
    genericProductName: plan.genericName,
    genericBrand: "Generic",
    genericStore: "Most pharmacies",
    nameBrandProductName: plan.brandName,
    nameBrand: plan.brandName,
    categoryId,
    activeIngredient: plan.activeIngredient,
    strength: plan.strengths[0] ?? null,
    dosageForm: plan.dosageForms[0] ?? null,
    isPrescription: plan.isPrescription,
    equivalenceBasis: "REGULATORY_BIOEQUIVALENT",
    equivalenceSource: `FDA Orange Book: ${plan.applicants.length} approved generic ${
      plan.applicants.length === 1 ? "manufacturer" : "manufacturers"
    }.`,
    equivalenceSourceUrl: ORANGE_BOOK_URL,
    equivalenceCheckedAt: new Date(),
    clinicalCaution: narrowTherapeuticIndexCaution(plan.activeIngredient),
    status: "APPROVED",
    verdict: "PENDING",
    confidenceScore: 0,
    totalVotes: 0,
  };
}
