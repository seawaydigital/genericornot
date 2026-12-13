/**
 * Upper bounds on user-submitted fields. The API routes enforce them and the
 * forms mirror them with maxLength, so people meet a limit while typing rather
 * than on submit.
 *
 * Without them one signed-in account can post megabytes per request (Vercel
 * accepts bodies up to 4.5 MB), and evidence publishes immediately into a
 * database with a hard storage cap.
 */
export const LIMITS = {
  productName: 200,
  brandName: 100,
  storeName: 100,
  evidenceTitle: 200,
  evidenceContent: 5000,
  url: 2048,
  searchQuery: 200,
  maxPrice: 10_000,
} as const;

/**
 * A link a reader can safely follow from a public page: absolute http(s)
 * only. Rejects javascript: and data: URLs, relative paths, and garbage.
 */
export function isSafeHttpUrl(value: string): boolean {
  if (value.length > LIMITS.url) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export type ParsedLink = { ok: true; value: string | null } | { ok: false };

/**
 * An optional link field from a request body. Absent or blank means no link —
 * forms send "" for a field left empty — and anything else must be a safe
 * http(s) URL.
 */
export function parseOptionalLink(value: unknown): ParsedLink {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const trimmed = value.trim();
  if (trimmed === "") return { ok: true, value: null };
  return isSafeHttpUrl(trimmed) ? { ok: true, value: trimmed } : { ok: false };
}
