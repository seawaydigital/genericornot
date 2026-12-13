/**
 * The seed begins by deleting every row in every table — users, votes,
 * comparisons and evidence included — and `.env` has pointed at production
 * before. Wiping a local database is routine; wiping anything else requires
 * the caller to name the exact host they mean, so a stray `npx prisma db seed`
 * cannot erase the live site.
 */

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export type SeedTarget = { ok: true; host: string } | { ok: false; reason: string };

export function checkSeedTarget(
  databaseUrl: string | undefined,
  confirmedHost: string | undefined
): SeedTarget {
  if (!databaseUrl) return { ok: false, reason: "DATABASE_URL is not set." };

  let host: string;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    return { ok: false, reason: "DATABASE_URL is not a valid URL." };
  }

  if (LOOPBACK_HOSTS.has(host) || host.endsWith(".localhost")) return { ok: true, host };
  if (confirmedHost === host) return { ok: true, host };

  return {
    ok: false,
    reason:
      `Refusing to seed ${host}: the seed deletes every user, vote, comparison and ` +
      `piece of evidence before inserting anything. If you really mean to wipe this ` +
      `database, re-run with SEED_CONFIRM_HOST=${host}`,
  };
}
