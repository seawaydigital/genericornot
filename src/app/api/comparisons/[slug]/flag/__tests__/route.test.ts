import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeSession, makeUser } from "@/test/fixtures";
import { NextRequest } from "next/server";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

const { flagCheck } = vi.hoisted(() => ({ flagCheck: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  flagLimiter: { check: flagCheck },
}));

import { getServerSession } from "next-auth";
const mockGetServerSession = vi.mocked(getServerSession);

import { POST } from "../route";

const SLUG = "generic-cereal-vs-frosted-flakes";

const flag = (slug = SLUG) =>
  POST(new NextRequest(`http://localhost/api/comparisons/${slug}/flag`, { method: "POST" }), {
    params: Promise.resolve({ slug }),
  });

function storedComparison(overrides: Record<string, unknown> = {}) {
  return { id: "comp-1", status: "APPROVED", flaggedOutdated: false, flagCount: 0, ...overrides };
}

describe("POST /api/comparisons/[slug]/flag", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flagCheck.mockReturnValue({ success: true, remaining: 19, resetAt: new Date() });
    mockGetServerSession.mockResolvedValue(makeSession({ id: "user-1" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-1" }));
    prismaMock.productComparison.findUnique.mockResolvedValue(storedComparison() as never);
    prismaMock.outdatedFlag.createMany.mockResolvedValue({ count: 1 });
    prismaMock.outdatedFlag.count.mockResolvedValue(1);
    prismaMock.productComparison.update.mockResolvedValue({
      flagCount: 1,
      flaggedOutdated: false,
    } as never);
  });

  it("returns 401 when not signed in", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const res = await flag();

    expect(res.status).toBe(401);
    expect(prismaMock.outdatedFlag.createMany).not.toHaveBeenCalled();
  });

  it("rejects a suspended account", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      makeUser({ id: "user-1", bannedAt: new Date("2026-10-20T12:00:00Z") })
    );

    const res = await flag();

    expect(res.status).toBe(403);
    expect(prismaMock.outdatedFlag.createMany).not.toHaveBeenCalled();
  });

  it("records one flag per person, ignoring repeats", async () => {
    await flag();

    expect(prismaMock.outdatedFlag.createMany).toHaveBeenCalledWith({
      data: [{ userId: "user-1", comparisonId: "comp-1" }],
      skipDuplicates: true,
    });
  });

  // The old route added one per click, so a single account could cross the
  // three-flag threshold on its own and mark anything "outdated".
  it("counts distinct people, not clicks", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      storedComparison({ flagCount: 2 }) as never
    );
    prismaMock.outdatedFlag.createMany.mockResolvedValue({ count: 0 }); // already flagged by this person
    prismaMock.outdatedFlag.count.mockResolvedValue(2);

    await flag();

    expect(prismaMock.productComparison.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "comp-1" },
        data: { flagCount: 2, flaggedOutdated: false },
      })
    );
  });

  it("marks the comparison outdated once three different people flag it", async () => {
    prismaMock.outdatedFlag.count.mockResolvedValue(3);

    await flag();

    expect(prismaMock.productComparison.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { flagCount: 3, flaggedOutdated: true } })
    );
  });

  it("keeps a comparison marked outdated once it has been", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      storedComparison({ flaggedOutdated: true, flagCount: 5 }) as never
    );
    prismaMock.outdatedFlag.count.mockResolvedValue(1);

    await flag();

    expect(prismaMock.productComparison.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { flagCount: 1, flaggedOutdated: true } })
    );
  });

  it("returns 404 for a comparison that is not published", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      storedComparison({ status: "PENDING" }) as never
    );

    const res = await flag();

    expect(res.status).toBe(404);
    expect(prismaMock.outdatedFlag.createMany).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown comparison", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(null);

    const res = await flag("no-such-comparison");

    expect(res.status).toBe(404);
  });

  it("rate limits flagging per account", async () => {
    flagCheck.mockReturnValue({ success: false, remaining: 0, resetAt: new Date() });

    const res = await flag();

    expect(res.status).toBe(429);
    expect(flagCheck).toHaveBeenCalledWith("user-1");
    expect(prismaMock.outdatedFlag.createMany).not.toHaveBeenCalled();
  });
});
