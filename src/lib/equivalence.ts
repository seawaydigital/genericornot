/**
 * Resolve the equivalence answer for a comparison — the page's primary content.
 *
 * This is deliberately a pure function over already-fetched rows rather than a
 * stored column. Pharma answers are derived from live FdaDrug rows, so the
 * monthly Orange Book refresh needs no cache-invalidation pass; non-pharma
 * answers come from manually asserted fields on the comparison itself.
 *
 * Language rule: every headline attributes the claim to whoever made it. We
 * report what the FDA determined; we never tell a reader that changing a
 * medication is safe, which is a clinician's call and not ours.
 */

export type EquivalenceBasis =
  | "REGULATORY_BIOEQUIVALENT"
  | "IDENTICAL_FORMULATION"
  | "SPEC_MATCH"
  | "SAME_MANUFACTURER"
  | "DIFFERS"
  | "UNVERIFIED";

export interface ComparisonForEquivalence {
  nameBrand: string;
  activeIngredient: string | null;
  strength: string | null;
  dosageForm: string | null;
  isPrescription: boolean | null;
  equivalenceBasis: EquivalenceBasis;
  equivalenceSource: string | null;
  equivalenceSourceUrl: string | null;
  clinicalCaution: string | null;
}

export interface FdaDrugForEquivalence {
  abRating: string | null;
  teCode: string | null;
  applicant: string;
  strength: string;
  dosageForm: string;
  rld: boolean;
  tradeName: string | null;
  marketingStatus: string;
}

export interface EquivalenceResult {
  basis: EquivalenceBasis;
  /** Plain statement of the answer, always attributed to its source. */
  headline: string;
  /** Supporting detail: manufacturers, strengths, or the asserted spec. */
  detail: string | null;
  /** Citation, where one exists. */
  sourceUrl: string | null;
  /** Clinical caution for this molecule, where one applies. */
  caution: string | null;
}

const ORANGE_BOOK_URL =
  "https://www.accessdata.fda.gov/scripts/cder/ob/index.cfm";

const UNVERIFIED_RESULT: Omit<EquivalenceResult, "caution"> = {
  basis: "UNVERIFIED",
  headline: "We haven't verified this one yet",
  detail: null,
  sourceUrl: null,
};

/**
 * Drugs where bioequivalence alone does not settle the substitution question.
 *
 * For these, small differences in absorption can matter clinically, and
 * switching products is contested even between AB-rated equivalents. Several
 * are among the most-prescribed drugs in the country, so this is a routine
 * case rather than an edge case.
 */
const NARROW_THERAPEUTIC_INDEX = [
  "levothyroxine",
  "warfarin",
  "digoxin",
  "lithium",
  "phenytoin",
  "carbamazepine",
  "theophylline",
  "tacrolimus",
  "cyclosporine",
  "valproic",
  "divalproex",
];

/**
 * Return a caution for narrow-therapeutic-index drugs, or null.
 *
 * Substring match on a lowercased string, because FDA ingredient names carry
 * salt forms ("LEVOTHYROXINE SODIUM") that a hand-entered field may omit.
 */
export function narrowTherapeuticIndexCaution(
  activeIngredient: string | null
): string | null {
  if (!activeIngredient) return null;

  const normalised = activeIngredient.toLowerCase();
  const isNarrow = NARROW_THERAPEUTIC_INDEX.some((drug) =>
    normalised.includes(drug)
  );
  if (!isNarrow) return null;

  return (
    "This medication has a narrow therapeutic index: small differences in " +
    "absorption can affect how well it works. Doctors and pharmacists often " +
    "advise staying on one manufacturer's version once you are stable on it. " +
    "Talk to your pharmacist before changing."
  );
}

function formatList(values: string[]): string {
  const unique = [...new Set(values)];
  if (unique.length <= 2) return unique.join(" and ");
  return `${unique.slice(0, -1).join(", ")}, and ${unique[unique.length - 1]}`;
}

export function resolveEquivalence(
  comparison: ComparisonForEquivalence,
  fdaDrugs: ReadonlyArray<FdaDrugForEquivalence>
): EquivalenceResult {
  // A hand-written caution wins; otherwise derive one from the molecule.
  const caution =
    comparison.clinicalCaution ??
    narrowTherapeuticIndexCaution(comparison.activeIngredient);

  // 1. A regulator's determination is the strongest evidence available, and
  //    outranks anything asserted by hand. Only non-RLD rows count: the
  //    Reference Listed Drug is the brand itself, which cannot be its own
  //    generic equivalent.
  const ratedGenerics = fdaDrugs.filter((drug) => !drug.rld && drug.abRating);

  if (ratedGenerics.length > 0) {
    const applicants = formatList(ratedGenerics.map((d) => d.applicant));
    const strengths = formatList(ratedGenerics.map((d) => d.strength));

    return {
      basis: "REGULATORY_BIOEQUIVALENT",
      headline: `The FDA rates these as bioequivalent to ${comparison.nameBrand}`,
      detail: `Made by ${applicants}. Available in ${strengths}.`,
      sourceUrl: ORANGE_BOOK_URL,
      caution,
    };
  }

  // 2. A deliberate human assertion beats anything we would otherwise infer.
  if (comparison.equivalenceBasis !== "UNVERIFIED") {
    return {
      basis: comparison.equivalenceBasis,
      headline: headlineFor(comparison.equivalenceBasis, comparison.nameBrand),
      detail: comparison.equivalenceSource,
      sourceUrl: comparison.equivalenceSourceUrl,
      caution,
    };
  }

  // 3. Most OTC drugs are absent from the Orange Book, so fall back to the
  //    formulation itself. Strength is required — the same ingredient at a
  //    different dose is not the same product.
  if (comparison.activeIngredient && comparison.strength) {
    const form = comparison.dosageForm ? ` ${comparison.dosageForm}` : "";

    return {
      basis: "IDENTICAL_FORMULATION",
      headline: "Same active ingredient, same strength",
      detail: `${comparison.activeIngredient} ${comparison.strength}${form}.`,
      sourceUrl: comparison.equivalenceSourceUrl,
      caution,
    };
  }

  return { ...UNVERIFIED_RESULT, caution };
}

function headlineFor(basis: EquivalenceBasis, nameBrand: string): string {
  switch (basis) {
    case "SPEC_MATCH":
      return "Built to the same specification";
    case "SAME_MANUFACTURER":
      return "Made by the same manufacturer";
    case "DIFFERS":
      return `This is not the same product as ${nameBrand}`;
    case "IDENTICAL_FORMULATION":
      return "Same active ingredient, same strength";
    case "REGULATORY_BIOEQUIVALENT":
      return `The FDA rates these as bioequivalent to ${nameBrand}`;
    default:
      return UNVERIFIED_RESULT.headline;
  }
}
