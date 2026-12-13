/**
 * Where to send someone after sign-in.
 *
 * Only a path on this site is accepted. Anything else — another origin, a
 * protocol-relative "//host", a backslash trick, control characters — falls
 * back to the homepage, so the sign-in page cannot be used as an open redirect.
 */
export function safeCallbackUrl(raw: string | string[] | null | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || value.length === 0) return "/";
  if (!value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  // A char-code loop rather than a regex: eslint's no-control-regex rejects
  // control characters in a pattern.
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return "/";
  }
  return value;
}
