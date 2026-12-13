type Verdict = "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" | "MIXED";

interface GenericStatusBadgeProps {
  verdict: string;
  savings: number | null;
  size?: "sm" | "md";
}

/**
 * What people who actually used the product reported.
 *
 * This is the secondary signal. Whether the generic is *equivalent* is a
 * sourced question answered by EquivalenceSignal; this answers the different
 * question of how it went in practice. Labels are phrased as lived experience
 * so a reader cannot mistake one signal for the other.
 *
 * PENDING deliberately has no entry: with nobody reporting there is nothing to
 * report. The old "Awaiting Votes" chip rendered directly beneath a sourced
 * FDA answer and implied the page had no answer yet.
 */
const verdictConfig: Record<
  Verdict,
  { icon: string; label: string; bgClass: string; textClass: string }
> = {
  SAME_QUALITY: {
    icon: "\u2713",
    label: "Worked the same",
    bgClass: "bg-emerald-50",
    textClass: "text-emerald-700",
  },
  CLOSE_ENOUGH: {
    icon: "~",
    label: "Close enough",
    bgClass: "bg-amber-50",
    textClass: "text-amber-700",
  },
  NOT_WORTH_IT: {
    icon: "\u2717",
    label: "Noticed a difference",
    bgClass: "bg-red-50",
    textClass: "text-red-700",
  },
  MIXED: {
    icon: "?",
    label: "Reports are mixed",
    bgClass: "bg-gray-100",
    textClass: "text-gray-700",
  },
};

export function GenericStatusBadge({ verdict, savings, size = "md" }: GenericStatusBadgeProps) {
  const config = verdictConfig[verdict as Verdict] ?? null;
  const showSavings =
    savings !== null &&
    savings > 0 &&
    verdict !== "NOT_WORTH_IT";

  const paddingClass = size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-sm";
  const iconClass = size === "sm" ? "text-xs font-bold" : "text-sm font-bold";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {config && (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full font-medium ${paddingClass} ${config.bgClass} ${config.textClass}`}
        >
          <span className={iconClass} aria-hidden="true">
            {config.icon}
          </span>
          {config.label}
        </span>
      )}
      {showSavings && (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
          Save {savings}%
        </span>
      )}
    </div>
  );
}
