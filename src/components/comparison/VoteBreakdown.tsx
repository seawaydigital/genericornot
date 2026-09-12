interface VoteBreakdownProps {
  sameQuality: number;
  closeEnough: number;
  notWorthIt: number;
  totalVotes: number;
}

export function VoteBreakdown({
  sameQuality,
  closeEnough,
  notWorthIt,
  totalVotes,
}: VoteBreakdownProps) {
  const total = totalVotes || 0;

  // No reports means no distribution. Showing 0%/0%/0% would read as a measured
  // result rather than an absence of data.
  if (total === 0) {
    return (
      <p className="text-xs text-gray-400 text-center">
        No reports yet — be the first to share your experience.
      </p>
    );
  }

  const sameQualityPct = Math.round((sameQuality / total) * 100);
  const closeEnoughPct = Math.round((closeEnough / total) * 100);
  const notWorthItPct = Math.round((notWorthIt / total) * 100);

  return (
    <div className="space-y-3">
      {/* Stacked bar */}
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-200">
        {total > 0 ? (
          <>
            {sameQualityPct > 0 && (
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{ width: `${sameQualityPct}%` }}
              />
            )}
            {closeEnoughPct > 0 && (
              <div
                className="bg-amber-500 transition-all duration-300"
                style={{ width: `${closeEnoughPct}%` }}
              />
            )}
            {notWorthItPct > 0 && (
              <div
                className="bg-red-500 transition-all duration-300"
                style={{ width: `${notWorthItPct}%` }}
              />
            )}
          </>
        ) : null}
      </div>

      {/* Labels */}
      <div className="grid grid-cols-3 gap-1 text-xs text-center">
        <div>
          <p className="text-emerald-700 font-semibold">{sameQualityPct}%</p>
          <p className="text-gray-400 mt-0.5">Worked the same</p>
        </div>
        <div>
          <p className="text-amber-700 font-semibold">{closeEnoughPct}%</p>
          <p className="text-gray-400 mt-0.5">Close enough</p>
        </div>
        <div>
          <p className="text-red-700 font-semibold">{notWorthItPct}%</p>
          <p className="text-gray-400 mt-0.5">Noticed a difference</p>
        </div>
      </div>
    </div>
  );
}
