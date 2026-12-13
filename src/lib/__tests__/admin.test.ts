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

import { requireAdmin } from "../admin";

describe("requireAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a request with no session", async () => {
    mockGetServerSession.mockResolvedValue(null);

    expect(await requireAdmin()).toMatchObject({ status: 401 });
  });

  it("rejects a regular user", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ role: "USER" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ role: "USER" }));

    expect(await requireAdmin()).toMatchObject({ status: 403 });
  });

  // The role in the token was copied at sign-in and lasts 30 days. Trusting it
  // would let a demoted admin keep approving and deleting for weeks.
  it("rejects a token that still says ADMIN after the account was demoted", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ role: "ADMIN" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ role: "USER" }));

    expect(await requireAdmin()).toMatchObject({ status: 403 });
  });

  it("accepts an account the database lists as ADMIN", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ id: "admin-1", role: "ADMIN" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "admin-1", role: "ADMIN" }));

    const result = await requireAdmin();

    expect("error" in result ? null : result.user.id).toBe("admin-1");
  });
});
