import Link from "next/link";
import { VoteButtons } from "@/components/comparison/VoteButtons";
import { brandedName } from "@/lib/seo";
import { formatCommunityRead } from "@/lib/vote-labels";
import type { AlternativeView } from "@/lib/hub";
import type { VoteValue } from "@/lib/verdict";

interface AlternativeRowProps {
  alternative: AlternativeView;
  myVote: VoteValue | null;
}

export function AlternativeRow({ alternative: a, myVote }: AlternativeRowProps) {
  return (
    // The id is the return anchor after sign-in (see VoteButtons).
    <article id={`vote-${a.id}`} className="glass rounded-2xl p-5 space-y-4 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-gray-900">
            {brandedName(a.brand, a.productName)}
          </h3>
          <p className="text-sm text-gray-600">
            {a.store}
            {a.price !== null && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">${a.price.toFixed(2)}</span>
              </>
            )}
          </p>
        </div>
        {a.savings !== null && a.savings > 0 && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700">
            Save {a.savings}%
          </span>
        )}
      </div>

      {a.fact && (
        <p className="text-sm text-gray-700">
          <span className="font-medium">{a.fact.headline}</span>
          {a.fact.sourceUrl && (
            <>
              {" "}
              <a
                href={a.fact.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0d1b4a] underline"
              >
                Source
              </a>
            </>
          )}
        </p>
      )}

      <p className="text-sm text-gray-600">{formatCommunityRead(a.read, "grocery")}</p>

      <VoteButtons
        comparisonId={a.id}
        variant="grocery"
        selfLookup={false}
        initialVote={myVote}
        compact
      />

      <Link
        href={`/compare/${a.slug}`}
        className="inline-block text-sm font-medium text-[#0d1b4a] hover:underline"
      >
        Details &amp; evidence &rarr;
      </Link>
    </article>
  );
}
