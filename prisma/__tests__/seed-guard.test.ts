import { describe, it, expect } from "vitest";
import { checkSeedTarget } from "../seed-guard";

const NEON_HOST = "ep-cool-name-123456.us-east-2.aws.neon.tech";
const NEON_URL = `postgresql://owner:secret@${NEON_HOST}/neondb?sslmode=require`;

// The seed deletes every user, vote and comparison before inserting anything,
// and the default .env has pointed at production before.
describe("checkSeedTarget", () => {
  it("refuses a remote database the caller has not named", () => {
    expect(checkSeedTarget(NEON_URL, undefined).ok).toBe(false);
  });

  it("tells the caller exactly what to set to proceed", () => {
    const result = checkSeedTarget(NEON_URL, undefined);
    expect(result.ok ? "" : result.reason).toContain(`SEED_CONFIRM_HOST=${NEON_HOST}`);
  });

  it("refuses when the confirmed host is a different database", () => {
    expect(checkSeedTarget(NEON_URL, "ep-other-999.us-east-2.aws.neon.tech").ok).toBe(false);
  });

  it("allows a remote database whose exact host was confirmed", () => {
    expect(checkSeedTarget(NEON_URL, NEON_HOST)).toEqual({ ok: true, host: NEON_HOST });
  });

  it.each([
    "postgresql://user:password@localhost:5432/genericornot",
    "postgresql://user:password@127.0.0.1:5432/genericornot",
    "postgres://user:password@[::1]:5432/genericornot",
    "postgresql://user:password@db.localhost:5432/genericornot",
  ])("allows a local database without confirmation: %s", (url) => {
    expect(checkSeedTarget(url, undefined).ok).toBe(true);
  });

  it("does not treat a lookalike hostname as local", () => {
    expect(checkSeedTarget("postgresql://u:p@localhost.example.com/db", undefined).ok).toBe(false);
  });

  it("refuses when DATABASE_URL is missing", () => {
    expect(checkSeedTarget(undefined, undefined).ok).toBe(false);
  });

  it("refuses a malformed DATABASE_URL", () => {
    expect(checkSeedTarget("not a url", undefined).ok).toBe(false);
  });
});
