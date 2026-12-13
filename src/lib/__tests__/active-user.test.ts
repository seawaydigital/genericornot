import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeSession, makeUser } from "@/test/fixtures";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

import { getServerSession } from "next-auth";
const mockGetServerSession = vi.mocked(getServerSession);

import { requireActiveUser } from "../active-user";

describe("requireActiveUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a request with no session", async () => {
    mockGetServerSession.mockResolvedValue(null);

    expect(await requireActiveUser()).toEqual({ error: "Unauthorized", status: 401 });
  });

  // Sessions are 30-day JWTs. Deleting an account does not revoke a token
  // that was already issued for it.
  it("rejects a token whose account no longer exists", async () => {
    mockGetServerSession.mockResolvedValue(makeSession());
    prismaMock.user.findUnique.mockResolvedValue(null);

    expect(await requireActiveUser()).toMatchObject({ status: 401 });
  });

  it("rejects a suspended account even though its token is still valid", async () => {
    mockGetServerSession.mockResolvedValue(makeSession());
    prismaMock.user.findUnique.mockResolvedValue(
      makeUser({ bannedAt: new Date("2026-10-20T12:00:00Z") })
    );

    expect(await requireActiveUser()).toMatchObject({ status: 403 });
  });

  it("returns the account for an active user", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ id: "user-7" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-7", bannedAt: null }));

    const result = await requireActiveUser();

    expect("error" in result ? null : result.user.id).toBe("user-7");
  });

  it("looks the account up by the session's user id", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ id: "user-7" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-7" }));

    await requireActiveUser();

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-7" } })
    );
  });
});
