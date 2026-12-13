"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { AlternativeRow } from "./AlternativeRow";
import type { AlternativeView } from "@/lib/hub";
import type { VoteValue } from "@/lib/verdict";

// Matches the API's batch limit.
const MAX_LOOKUP = 50;

export function HubAlternatives({ alternatives }: { alternatives: AlternativeView[] }) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const [myVotes, setMyVotes] = useState<Record<string, VoteValue>>({});
  const ids = alternatives
    .slice(0, MAX_LOOKUP)
    .map((a) => a.id)
    .join(",");

  // The hub is ISR-cached for everyone, so the reader's own votes are fetched
  // here — once for the whole list rather than once per row.
  useEffect(() => {
    if (!userId || !ids) return;
    let cancelled = false;
    fetch(`/api/votes?comparisonIds=${encodeURIComponent(ids)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { votes?: Record<string, VoteValue> } | null) => {
        if (!cancelled && data?.votes) setMyVotes(data.votes);
      })
      .catch(() => {
        // Missing highlights are cosmetic; voting still works.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, ids]);

  return (
    <ol className="space-y-4">
      {alternatives.map((alternative) => (
        <li key={alternative.id}>
          <AlternativeRow alternative={alternative} myVote={myVotes[alternative.id] ?? null} />
        </li>
      ))}
    </ol>
  );
}
