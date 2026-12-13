import type { VoteValue } from "./verdict";

/**
 * A signed-out tap on a vote button is held here while the reader signs in,
 * then cast when they land back on the page. sessionStorage is per tab and
 * cleared when the tab closes, which is the lifetime we want.
 */
export const PENDING_VOTE_KEY = "gon:pendingVote";
export const PENDING_VOTE_TTL_MS = 30 * 60 * 1000;

const VALUES: ReadonlyArray<VoteValue> = ["SAME_QUALITY", "CLOSE_ENOUGH", "NOT_WORTH_IT"];

export function getSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Private mode or blocked storage: fall back to a plain sign-in redirect.
    return null;
  }
}

export function savePendingVote(
  storage: Storage | null,
  vote: { comparisonId: string; value: VoteValue },
  now = Date.now()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PENDING_VOTE_KEY, JSON.stringify({ ...vote, at: now }));
    return true;
  } catch {
    return false;
  }
}

/** Returns and clears the held vote if it belongs to this comparison. */
export function takePendingVote(
  storage: Storage | null,
  comparisonId: string,
  now = Date.now()
): VoteValue | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(PENDING_VOTE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: { comparisonId?: unknown; value?: unknown; at?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    storage.removeItem(PENDING_VOTE_KEY);
    return null;
  }

  const valid =
    typeof parsed.comparisonId === "string" &&
    typeof parsed.at === "number" &&
    VALUES.includes(parsed.value as VoteValue);
  if (!valid || now - (parsed.at as number) > PENDING_VOTE_TTL_MS) {
    storage.removeItem(PENDING_VOTE_KEY);
    return null;
  }
  if (parsed.comparisonId !== comparisonId) return null;

  storage.removeItem(PENDING_VOTE_KEY);
  return parsed.value as VoteValue;
}
