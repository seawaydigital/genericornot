import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock, asMock } from "@/test/mock-prisma";
import { makeComparison, makeUser } from "@/test/fixtures";
import { NextRequest } from "next/server";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

vi.mock("@/lib/rate-limit", () => ({
  voteLimiter: { check: vi.fn(() => ({ success: true, remaining: 9, resetAt: new Date() })) },
  submissionLimiter: { check: vi.fn(() => ({ success: true, remaining: 4, resetAt: new Date() })) },
  evidenceLimiter: { check: vi.fn(() => ({ success: true, remaining: 9, resetAt: new Date() })) },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { revalidatePath } from "next/cache";
const mockRevalidatePath = vi.mocked(revalidatePath);

import { getServerSession } from "next-auth";
const mockGetServerSession = vi.mocked(getServerSession);

import { GET, POST } from "../route";

const makePostRequest = (body: unknown) =>
  new NextRequest("http://localhost/api/votes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const makeGetRequest = (comparisonId: string) =>
  new NextRequest(`http://localhost/api/votes?comparisonId=${comparisonId}`, {
    method: "GET",
  });

const mockSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@test.com",
    role: "USER",
    username: "test-123",
  },
  expires: "2099-01-01",
};

const mockApprovedComparison = {
  ...makeComparison({
    id: "comp-1",
    slug: "generic-cereal-vs-frosted-flakes",
    genericProductName: "Generic Cereal",
    genericBrand: "Store Brand",
    genericStore: "Walmart",
    genericPrice: 2.99,
    genericImageUrl: null,
    nameBrandProductName: "Frosted Flakes",
    nameBrand: "Kellogg's",
    nameBrandPrice: 4.99,
    nameBrandImageUrl: null,
    categoryId: "cat-1",
    verdict: "PENDING",
    confidenceScore: 0,
    totalVotes: 0,
    status: "APPROVED",
    rejectionReason: null,
    submittedById: "user-2",
    createdAt: new Date("2026-04-01"),
    updatedAt: new Date("2026-04-01"),
  }),
};

const mockVote = {
  id: "vote-1",
  userId: "user-1",
  comparisonId: "comp-1",
  value: "SAME_QUALITY" as const,
  createdAt: new Date("2026-04-05"),
  updatedAt: new Date("2026-04-05"),
};

const mockOldUser = makeUser({
  id: "user-1",
  createdAt: new Date("2025-01-01"), // well over 1 hour old
});

describe("POST /api/votes", () => {
  // The comparison page is served from the ISR cache; a fresh vote must
  // invalidate it or the reader's own vote vanishes on reload.
  it("revalidates the comparison page after a vote", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue(mockApprovedComparison);
    prismaMock.vote.upsert.mockResolvedValue(mockVote);
    asMock(prismaMock.vote.groupBy).mockResolvedValue([] as never);
    prismaMock.productComparison.update.mockResolvedValue(mockApprovedComparison);

    await POST(makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" }));

    expect(mockRevalidatePath).toHaveBeenCalledWith(`/compare/${mockApprovedComparison.slug}`);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: user exists and is old enough to vote
    prismaMock.user.findUnique.mockResolvedValue(mockOldUser as never);
  });

  it("returns 401 when not authenticated", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const req = makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBeDefined();
  });

  // A suspension has to bite immediately, not when the 30-day token expires.
  it("rejects a suspended account", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.user.findUnique.mockResolvedValue(
      makeUser({ id: "user-1", createdAt: new Date("2025-01-01"), bannedAt: new Date("2026-10-20") })
    );

    const res = await POST(makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" }));

    expect(res.status).toBe(403);
    expect(prismaMock.vote.upsert).not.toHaveBeenCalled();
  });

  it("returns 400 for missing comparisonId", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);

    const req = makePostRequest({ value: "SAME_QUALITY" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBeDefined();
  });

  it("returns 400 for missing vote value", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);

    const req = makePostRequest({ comparisonId: "comp-1" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBeDefined();
  });

  it("returns 400 for invalid vote value", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);

    const req = makePostRequest({ comparisonId: "comp-1", value: "INVALID_VALUE" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBeDefined();
  });

  it("returns 404 for non-existent comparison", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue(null);

    const req = makePostRequest({ comparisonId: "nonexistent", value: "SAME_QUALITY" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBeDefined();
  });

  it("returns 404 for non-APPROVED comparison", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue({
      ...mockApprovedComparison,
      status: "PENDING" as const,
    });

    const req = makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBeDefined();
  });

  it("casts a new vote and returns updated verdict", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue(mockApprovedComparison);
    prismaMock.vote.upsert.mockResolvedValue(mockVote);
    asMock(prismaMock.vote.groupBy).mockResolvedValue([
      { value: "SAME_QUALITY", _count: 3 },
      { value: "CLOSE_ENOUGH", _count: 1 },
      { value: "NOT_WORTH_IT", _count: 1 },
    ] as never);
    prismaMock.productComparison.update.mockResolvedValue({
      ...mockApprovedComparison,
      verdict: "PENDING" as const,
      confidenceScore: 0,
      totalVotes: 5,
    });

    const req = makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.verdict).toBeDefined();
    expect(body.totalVotes).toBe(5);
    expect(body.vote).toBeDefined();
    expect(body.vote.value).toBe("SAME_QUALITY");

    expect(prismaMock.vote.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_comparisonId: { userId: "user-1", comparisonId: "comp-1" } },
        create: expect.objectContaining({ value: "SAME_QUALITY", userId: "user-1", comparisonId: "comp-1" }),
        update: expect.objectContaining({ value: "SAME_QUALITY" }),
      })
    );
  });

  it("changes existing vote (upsert) and verdict recomputes", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue(mockApprovedComparison);
    prismaMock.vote.upsert.mockResolvedValue({ ...mockVote, value: "NOT_WORTH_IT" as const });
    asMock(prismaMock.vote.groupBy).mockResolvedValue([
      { value: "SAME_QUALITY", _count: 2 },
      { value: "NOT_WORTH_IT", _count: 5 },
    ] as never);
    prismaMock.productComparison.update.mockResolvedValue({
      ...mockApprovedComparison,
      verdict: "NOT_WORTH_IT" as const,
      confidenceScore: 71,
      totalVotes: 7,
    });

    const req = makePostRequest({ comparisonId: "comp-1", value: "NOT_WORTH_IT" });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.verdict).toBe("NOT_WORTH_IT");
    expect(body.vote.value).toBe("NOT_WORTH_IT");

    expect(prismaMock.productComparison.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "comp-1" },
        data: expect.objectContaining({
          verdict: "NOT_WORTH_IT",
        }),
      })
    );
  });

  // The hour-long wait stopped every first-time visitor from voting in the
  // session they signed up in. Rate limiting still applies.
  it("lets a brand-new account vote", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.user.findUnique.mockResolvedValue({ id: "user-1", createdAt: new Date() } as never);
    prismaMock.productComparison.findUnique.mockResolvedValue(mockApprovedComparison);
    prismaMock.vote.upsert.mockResolvedValue(mockVote);
    asMock(prismaMock.vote.groupBy).mockResolvedValue([] as never);
    prismaMock.productComparison.update.mockResolvedValue(mockApprovedComparison);

    const res = await POST(makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" }));

    expect(res.status).toBe(200);
  });

  it("revalidates the brand item hub when the comparison belongs to one", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue({
      ...mockApprovedComparison,
      brandItem: { slug: "general-mills-cheerios" },
    } as never);
    prismaMock.vote.upsert.mockResolvedValue(mockVote);
    asMock(prismaMock.vote.groupBy).mockResolvedValue([] as never);
    prismaMock.productComparison.update.mockResolvedValue(mockApprovedComparison);

    await POST(makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" }));

    expect(mockRevalidatePath).toHaveBeenCalledWith("/item/general-mills-cheerios");
  });
});

describe("GET /api/votes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when not authenticated", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const req = makeGetRequest("comp-1");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBeDefined();
  });

  it("returns 400 when comparisonId is missing", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);

    const req = new NextRequest("http://localhost/api/votes", { method: "GET" });
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBeDefined();
  });

  it("returns user's existing vote for a comparison", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.vote.findUnique.mockResolvedValue(mockVote);

    const req = makeGetRequest("comp-1");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.vote).toBeDefined();
    expect(body.vote.value).toBe("SAME_QUALITY");
    expect(body.vote.userId).toBe("user-1");

    expect(prismaMock.vote.findUnique).toHaveBeenCalledWith({
      where: { userId_comparisonId: { userId: "user-1", comparisonId: "comp-1" } },
    });
  });

  it("returns null when user hasn't voted on a comparison", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.vote.findUnique.mockResolvedValue(null);

    const req = makeGetRequest("comp-1");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.vote).toBeNull();
  });
});

describe("GET /api/votes?comparisonIds=", () => {
  beforeEach(() => vi.clearAllMocks());

  const batch = (ids: string) =>
    new NextRequest(`http://localhost/api/votes?comparisonIds=${ids}`, { method: "GET" });

  it("returns 401 when not authenticated", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const res = await GET(batch("a,b"));
    expect(res.status).toBe(401);
  });

  it("returns the reader's votes keyed by comparison, in one query", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.vote.findMany.mockResolvedValue([
      { comparisonId: "b", value: "CLOSE_ENOUGH" },
    ] as never);

    const res = await GET(batch("a,b,a"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ votes: { b: "CLOSE_ENOUGH" } });
    expect(prismaMock.vote.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1", comparisonId: { in: ["a", "b"] } },
      select: { comparisonId: true, value: true },
    });
  });

  it("rejects an empty or oversized list", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    expect((await GET(batch(""))).status).toBe(400);
    const tooMany = Array.from({ length: 51 }, (_, i) => `id${i}`).join(",");
    expect((await GET(batch(tooMany))).status).toBe(400);
  });
});
