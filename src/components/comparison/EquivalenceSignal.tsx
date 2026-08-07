import type { EquivalenceBasis, EquivalenceResult } from "@/lib/equivalence";

interface EquivalenceSignalProps {
  result: EquivalenceResult;
}

/**
 * The page's primary answer: whether the generic is actually the same, and how
 * we know. Every tier names its source so a reader can check the claim rather
 * than take our word for it.
 *
 * The clinical caution deliberately does not render here — it gets its own
 * prominent block, because a footnote on a badge is the wrong weight for
 * "talk to your pharmacist before changing".
 */

const basisPresentation: Record<
  EquivalenceBasis,
  { label: string; sourceName: string; tone: string; accent: string }
> = {
  REGULATORY_BIOEQUIVALENT: {
    label: "Regulator-verified",
    sourceName: "FDA Orange Book",
    tone: "bg-blue-50 text-blue-700",
    accent: "border-blue-200",
  },
  IDENTICAL_FORMULATION: {
    label: "Formulation match",
    sourceName: "Product labelling",
    tone: "bg-emerald-50 text-emerald-700",
    accent: "border-emerald-200",
  },
  SPEC_MATCH: {
    label: "Specification match",
    sourceName: "Manufacturer specifications",
    tone: "bg-emerald-50 text-emerald-700",
    accent: "border-emerald-200",
  },
  SAME_MANUFACTURER: {
    label: "Same manufacturer",
    sourceName: "Manufacturing records",
    tone: "bg-emerald-50 text-emerald-700",
    accent: "border-emerald-200",
  },
  DIFFERS: {
    label: "Not equivalent",
    sourceName: "Product comparison",
    tone: "bg-red-50 text-red-700",
    accent: "border-red-200",
  },
  UNVERIFIED: {
    label: "Unverified",
    sourceName: "No source yet",
    tone: "bg-gray-100 text-gray-500",
    accent: "border-gray-200",
  },
};

export function EquivalenceSignal({ result }: EquivalenceSignalProps) {
  const presentation = basisPresentation[result.basis];

  return (
    <section
      aria-labelledby="equivalence-heading"
      className={`rounded-xl border ${presentation.accent} bg-white p-6`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${presentation.tone}`}
        >
          {presentation.label}
        </span>
        <span className="text-xs text-gray-400">{presentation.sourceName}</span>
      </div>

      <h2
        id="equivalence-heading"
        className="mt-3 text-xl font-semibold tracking-tight text-gray-900"
      >
        {result.headline}
      </h2>

      {result.detail && (
        <p className="mt-2 text-sm leading-relaxed text-gray-700">{result.detail}</p>
      )}

      {result.sourceUrl && (
        <a
          href={result.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-[#0d1b4a] underline underline-offset-2 hover:text-[#1e3a7a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d1b4a]"
        >
          Check the source
          <span aria-hidden="true">&rarr;</span>
        </a>
      )}
    </section>
  );
}
