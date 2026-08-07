interface ClinicalCautionProps {
  caution: string | null;
}

/**
 * Prominent warning for drugs where an AB rating does not settle the
 * substitution question — narrow therapeutic index medications, mainly.
 *
 * This is a full block rather than a footnote because the whole point is that
 * the equivalence answer directly above it is not the end of the discussion.
 * Several NTI drugs are among the most-prescribed in the country, so readers
 * will hit this regularly.
 */
export function ClinicalCaution({ caution }: ClinicalCautionProps) {
  if (!caution) return null;

  return (
    <aside
      role="note"
      className="rounded-xl border border-amber-200 bg-amber-50 p-5"
    >
      <h2 className="text-sm font-semibold text-amber-900">
        Before you switch
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-amber-900">{caution}</p>
    </aside>
  );
}

/**
 * Standing disclaimer for every drug page.
 *
 * We report what regulators determined. We do not tell anyone that changing
 * their medication is safe — that judgement belongs to their pharmacist or
 * prescriber, who knows things about the reader that we never will.
 */
export function MedicalDisclaimer() {
  return (
    <p className="text-xs leading-relaxed text-gray-400">
      This page reports publicly available regulatory and product information.
      It is not medical advice. Talk to your pharmacist or doctor before
      changing any medication.
    </p>
  );
}
