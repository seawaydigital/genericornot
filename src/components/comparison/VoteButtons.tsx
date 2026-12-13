"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import type { VoteValue } from "@/lib/verdict";
import { VOTE_LABELS, type VoteVariant } from "@/lib/vote-labels";
import { getSessionStorage, savePendingVote, takePendingVote } from "@/lib/pending-vote";
import { navigateTo } from "@/lib/navigate";

interface VoteButtonsProps {
  comparisonId: string;
  variant?: VoteVariant;
  /**
   * When false, the parent supplies the reader's vote through `initialVote`
   * (a hub loads every row's vote in one request) and no lookup runs here.
   */
  selfLookup?: boolean;
  initialVote?: VoteValue | null;
  /** Hub rows: one tight row of buttons and no prompt. */
  compact?: boolean;
  initialVoteCounts?: {
    sameQuality: number;
    closeEnough: number;
    notWorthIt: number;
  };
}

const ORDER: VoteValue[] = ["SAME_QUALITY", "CLOSE_ENOUGH", "NOT_WORTH_IT"];

const STYLES: Record<VoteValue, { emoji: string; selectedClass: string; unselectedClass: string }> = {
  SAME_QUALITY: {
    emoji: "👍",
    selectedClass: "bg-emerald-50 border-emerald-300 text-emerald-700",
    unselectedClass:
      "bg-white border-gray-200 text-gray-500 hover:border-emerald-200 hover:text-emerald-600",
  },
  CLOSE_ENOUGH: {
    emoji: "🤷",
    selectedClass: "bg-amber-50 border-amber-300 text-amber-700",
    unselectedClass:
      "bg-white border-gray-200 text-gray-500 hover:border-amber-200 hover:text-amber-600",
  },
  NOT_WORTH_IT: {
    emoji: "👎",
    selectedClass: "bg-red-50 border-red-300 text-red-700",
    unselectedClass:
      "bg-white border-gray-200 text-gray-500 hover:border-red-200 hover:text-red-600",
  },
};

const PROMPTS: Record<VoteVariant, string> = {
  grocery: "Is the store brand worth it?",
  pharma: "Did the generic work for you?",
};

export function VoteButtons({
  comparisonId,
  variant = "pharma",
  selfLookup = true,
  initialVote = null,
  compact = false,
}: VoteButtonsProps) {
  const { data: session, status } = useSession();
  // undefined until the reader taps; after that their tap wins over any lookup.
  const [ownVote, setOwnVote] = useState<VoteValue | null | undefined>(undefined);
  const [lookedUp, setLookedUp] = useState<VoteValue | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const resumed = useRef(false);

  const currentVote: VoteValue | null =
    ownVote !== undefined ? ownVote : ((selfLookup ? lookedUp : null) ?? initialVote ?? null);

  // The page is served from the ISR cache and knows nothing about the reader,
  // so their existing vote is looked up here once the session resolves.
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId || !selfLookup) return;
    let cancelled = false;
    fetch(`/api/votes?comparisonId=${encodeURIComponent(comparisonId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { vote?: { value: VoteValue } | null } | null) => {
        if (!cancelled && data?.vote?.value) setLookedUp(data.vote.value);
      })
      .catch(() => {
        // A missing highlight is cosmetic; the reader can still vote.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, comparisonId, selfLookup]);

  function startSignIn(value: VoteValue) {
    savePendingVote(getSessionStorage(), { comparisonId, value });
    const returnTo = `${window.location.pathname}${window.location.search}#vote-${comparisonId}`;
    navigateTo(`/auth/signin?callbackUrl=${encodeURIComponent(returnTo)}`);
  }

  async function castVote(value: VoteValue, announce: boolean) {
    const previous = ownVote;
    setOwnVote(value);
    setError(null);
    setNotice(null);
    setIsLoading(true);

    try {
      const res = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comparisonId, value }),
      });

      if (res.ok) {
        if (announce) setNotice("Saved your vote");
        return;
      }

      setOwnVote(previous);
      if (res.status === 401) {
        startSignIn(value);
        return;
      }
      if (res.status === 429) {
        setError("Slow down a moment — too many votes in a row.");
        return;
      }
      let message = "Failed to save your vote. Please try again.";
      try {
        const data = await res.json();
        if (typeof data?.error === "string") message = data.error;
      } catch {
        // Keep the default message.
      }
      setError(message);
    } catch {
      setOwnVote(previous);
      setError("Network error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  // Back from sign-in with a vote held from before: cast it once.
  useEffect(() => {
    if (status !== "authenticated" || resumed.current) return;
    resumed.current = true;
    const pending = takePendingVote(getSessionStorage(), comparisonId);
    if (!pending) return;
    // Deferred so the optimistic state update does not run inside the effect body.
    void Promise.resolve().then(() => castVote(pending, true));
    // castVote is recreated every render; this must run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, comparisonId]);

  function handleClick(value: VoteValue) {
    if (isLoading || status === "loading") return;
    if (status !== "authenticated") {
      startSignIn(value);
      return;
    }
    if (value === currentVote) return;
    void castVote(value, false);
  }

  const labels = VOTE_LABELS[variant];
  const disabled = isLoading || status === "loading";

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {!compact && <p className="text-gray-500 text-sm font-medium">{PROMPTS[variant]}</p>}
      <div
        role="group"
        aria-label={PROMPTS[variant]}
        className={compact ? "flex gap-2" : "flex flex-col sm:flex-row gap-3"}
      >
        {ORDER.map((value) => {
          const style = STYLES[value];
          const isSelected = currentVote === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => handleClick(value)}
              disabled={disabled}
              aria-pressed={isSelected}
              className={`flex-1 flex items-center border font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed ${
                compact
                  ? "flex-row justify-center gap-1.5 rounded-xl px-2 py-2 text-xs sm:text-sm"
                  : "flex-col gap-1.5 rounded-2xl px-3 py-3 text-sm"
              } ${isSelected ? style.selectedClass : style.unselectedClass}`}
            >
              <span className={compact ? "text-base" : "text-xl"} aria-hidden="true">
                {style.emoji}
              </span>
              <span>{labels[value]}</span>
            </button>
          );
        })}
      </div>
      {status === "unauthenticated" && !compact && (
        <p className="text-gray-500 text-xs text-center">
          Tap to rate — we&apos;ll ask you to sign in first.
        </p>
      )}
      {notice && (
        <p role="status" className="text-emerald-700 text-xs text-center">
          {notice}
        </p>
      )}
      {error && (
        <p className="text-red-600 text-xs text-center" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
