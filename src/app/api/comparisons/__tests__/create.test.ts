import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeComparison, makeSession, makeUser } from "@/test/fixtures";
import { NextRequest } from "next/server";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

vi.mock("@/lib/rate-limit", () => ({
  submissionLimiter: { check: vi.fn(() => ({ success: true, remaining: 4, resetAt: new Date() })) },
  voteLimiter: { check: vi.fn(() => ({ success: true, remaining: 9, resetAt: new Date() })) },
  evidenceLimiter: { check: vi.fn(() => ({ success: true, remaining: 9, resetAt: new Date() })) },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { revalidatePath } from "next/cache";

import { getServerSession } from "next-auth";
const mockGetServerSession = vi.mocked(getServerSession);

import { POST } from "../route";

const makePostRequest = (body: unknown) =>
  new NextRequest("http://localhost/api/comparisons", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const validBody = {
  genericProductName: "Great Value Cereal",
  genericBrand: "Great Value",
  genericStore: "Walmart",
  nameBrandProductName: "Frosted Flakes",
  nameBrand: "Kellogg's",
  categoryId: "cat-1",
};

const mockCreatedComparison = {
  ...makeComparison({
    id: "comp-new",
    slug: "great-value-cereal-vs-frosted-flakes",
    genericProductName: "Great Value Cereal",
    genericBrand: "Great Value",
    genericStore: "Walmart",
    genericPrice: null,
    genericImageUrl: null,
    nameBrandProductName: "Frosted Flakes",
    nameBrand: "Kellogg's",
    nameBrandPrice: null,
    nameBrandImageUrl: null,
    categoryId: "cat-1",
    verdict: "PENDING",
    confidenceScore: 0,
    totalVotes: 0,
    status: "PENDING",
    rejectionReason: null,
    submittedById: "user-1",
    createdAt: new Date("2026-04-05"),
    updatedAt: new Date("2026-04-05"),
  }),
};

describe("POST /api/comparisons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-1" }));
  });

  it("returns 401 when not authenticated", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const req = makePostRequest(validBody);
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBeDefined();
  });

  it("returns 400 when required fields are missing", async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        id: "user-1",
        name: "Test",
        email: "test@test.com",
        role: "USER",
        username: "test-123",
      },
      expires: "2099-01-01",
    });

    const incompleteBody = {
      genericProductName: "Great Value Cereal",
      // missing genericBrand, genericStore, nameBrandProductName, nameBrand, categoryId
    };

    const req = makePostRequest(incompleteBody);
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.errors).toBeDefined();
    expect(body.errors).toHaveProperty("genericBrand");
    expect(body.errors).toHaveProperty("genericStore");
    expect(body.errors).toHaveProperty("nameBrandProductName");
    expect(body.errors).toHaveProperty("nameBrand");
    expect(body.errors).toHaveProperty("categoryId");
  });

  it("returns 400 for each individually missing required field", async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        id: "user-1",
        name: "Test",
        email: "test@test.com",
        role: "USER",
        username: "test-123",
      },
      expires: "2099-01-01",
    });

    const requiredFields = [
      "genericProductName",
      "genericBrand",
      "genericStore",
      "nameBrandProductName",
      "nameBrand",
      "categoryId",
    ];

    for (const field of requiredFields) {
      const body = { ...validBody, [field]: "" };
      const req = makePostRequest(body);
      const res = await POST(req);
      const resBody = await res.json();

      expect(res.status).toBe(400);
      expect(resBody.errors).toHaveProperty(field);
    }
  });

  it("creates comparison with PENDING status and auto-generated slug", async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        id: "user-1",
        name: "Test",
        email: "test@test.com",
        role: "USER",
        username: "test-123",
      },
      expires: "2099-01-01",
    });

    // generateUniqueSlug calls findFirst — no collision
    prismaMock.productComparison.findFirst.mockResolvedValue(null);
    prismaMock.productComparison.create.mockResolvedValue(
      mockCreatedComparison
    );

    const req = makePostRequest(validBody);
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.comparison).toBeDefined();
    expect(body.comparison.status).toBe("PENDING");
    expect(body.comparison.verdict).toBe("PENDING");
    expect(body.comparison.submittedById).toBe("user-1");

    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "PENDING",
          verdict: "PENDING",
          submittedById: "user-1",
          genericProductName: "Great Value Cereal",
          nameBrandProductName: "Frosted Flakes",
          categoryId: "cat-1",
        }),
      })
    );
  });

  it("slug is auto-generated from product names", async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        id: "user-1",
        name: "Test",
        email: "test@test.com",
        role: "USER",
        username: "test-123",
      },
      expires: "2099-01-01",
    });

    prismaMock.productComparison.findFirst.mockResolvedValue(null);
    prismaMock.productComparison.create.mockResolvedValue(
      mockCreatedComparison
    );

    const req = makePostRequest(validBody);
    await POST(req);

    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          slug: "great-value-cereal-vs-frosted-flakes",
        }),
      })
    );
  });

  it("accepts optional price and image fields", async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        id: "user-1",
        name: "Test",
        email: "test@test.com",
        role: "USER",
        username: "test-123",
      },
      expires: "2099-01-01",
    });

    prismaMock.productComparison.findFirst.mockResolvedValue(null);
    const compWithPrices = makeComparison({
      ...mockCreatedComparison,
      genericPrice: 2.99,
      nameBrandPrice: 4.99,
      genericImageUrl: "https://r2.example.com/generic.jpg",
      nameBrandImageUrl: "https://r2.example.com/namebrand.jpg",
    });
    prismaMock.productComparison.create.mockResolvedValue(compWithPrices);

    const bodyWithOptionals = {
      ...validBody,
      genericPrice: 2.99,
      nameBrandPrice: 4.99,
      genericImageUrl: "https://r2.example.com/generic.jpg",
      nameBrandImageUrl: "https://r2.example.com/namebrand.jpg",
    };

    const req = makePostRequest(bodyWithOptionals);
    const res = await POST(req);

    expect(res.status).toBe(201);
    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          genericPrice: 2.99,
          nameBrandPrice: 4.99,
          genericImageUrl: "https://r2.example.com/generic.jpg",
          nameBrandImageUrl: "https://r2.example.com/namebrand.jpg",
        }),
      })
    );
  });
});

describe("POST /api/comparisons input limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerSession.mockResolvedValue(makeSession({ id: "user-1" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-1" }));
    prismaMock.productComparison.findFirst.mockResolvedValue(null);
    prismaMock.productComparison.create.mockResolvedValue(mockCreatedComparison);
  });

  it.each([
    ["genericProductName", 200],
    ["nameBrandProductName", 200],
    ["genericBrand", 100],
    ["nameBrand", 100],
    ["genericStore", 100],
  ])("rejects %s longer than %i characters", async (field, max) => {
    const res = await POST(makePostRequest({ ...validBody, [field]: "x".repeat(max + 1) }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.errors).toHaveProperty(field);
    expect(prismaMock.productComparison.create).not.toHaveBeenCalled();
  });

  it("accepts a product name of exactly 200 characters", async () => {
    const res = await POST(makePostRequest({ ...validBody, genericProductName: "x".repeat(200) }));

    expect(res.status).toBe(201);
  });

  it("rejects a negative price", async () => {
    const res = await POST(makePostRequest({ ...validBody, genericPrice: -1 }));

    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("genericPrice");
  });

  it("rejects an implausibly large price", async () => {
    const res = await POST(makePostRequest({ ...validBody, nameBrandPrice: 1e9 }));

    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("nameBrandPrice");
  });

  it("rejects an image link that is not http(s)", async () => {
    const res = await POST(
      makePostRequest({ ...validBody, genericImageUrl: "javascript:alert(1)" })
    );

    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("genericImageUrl");
  });

  it("rejects a suspended account", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      makeUser({ id: "user-1", bannedAt: new Date("2026-10-20T12:00:00Z") })
    );

    const res = await POST(makePostRequest(validBody));

    expect(res.status).toBe(403);
    expect(prismaMock.productComparison.create).not.toHaveBeenCalled();
  });
});

describe("POST /api/comparisons with a brand item", () => {
  const user = { user: { id: "user-1", name: "T", email: "t@t.com", role: "USER", username: "t" }, expires: "2099-01-01" };
  const admin = { ...user, user: { ...user.user, role: "ADMIN" } };
  const body = {
    brandItemId: "bi-1",
    genericProductName: "Great Value Toasted Oats",
    genericBrand: "Great Value",
    genericStore: "Walmart",
    genericPrice: 2.5,
    // Ignored: the brand item decides these.
    nameBrand: "Wrong",
    nameBrandProductName: "Wrong",
    categoryId: "wrong",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.productComparison.findFirst.mockResolvedValue(null);
    prismaMock.productComparison.create.mockResolvedValue(makeComparison({ id: "c-new" }) as never);
    // requireActiveUser reads the account (and its role) from the database.
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-1" }));
  });

  it("takes the name-brand fields from the brand item", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    const res = await POST(makePostRequest(body));

    expect(res.status).toBe(201);
    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          brandItemId: "bi-1",
          nameBrand: "General Mills",
          nameBrandProductName: "General Mills Cheerios",
          categoryId: "cat-1",
          status: "PENDING",
        }),
      })
    );
  });

  it("does not need name-brand fields when a brand item is given", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);
    const minimal = {
      brandItemId: body.brandItemId,
      genericProductName: body.genericProductName,
      genericBrand: body.genericBrand,
      genericStore: body.genericStore,
    };

    expect((await POST(makePostRequest(minimal))).status).toBe(201);
  });

  it("hides someone else's pending brand item", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(
      makeBrandItem({ status: "PENDING", submittedById: "someone-else" }) as never
    );

    expect((await POST(makePostRequest(body))).status).toBe(404);
  });

  it("publishes an admin's store brand, approves its pending hub, and refreshes the hub", async () => {
    mockGetServerSession.mockResolvedValue(admin);
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-1", role: "ADMIN" }));
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);

    await POST(makePostRequest(body));

    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) })
    );
    expect(prismaMock.brandItem.update).toHaveBeenCalledWith({
      where: { id: "bi-1" },
      data: { status: "APPROVED" },
    });
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/item/general-mills-cheerios");
  });

  it("keeps the submitter's note as community evidence", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    await POST(makePostRequest({ ...body, note: "  Tastes identical.  " }));

    expect(prismaMock.evidence.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        comparisonId: "c-new",
        userId: "user-1",
        type: "OTHER",
        content: "Tastes identical.",
        confidence: "COMMUNITY",
      }),
    });
  });
  // The fast path trusts the database role, not a token minted up to 30 days ago.
  it("keeps a store brand pending when the token says ADMIN but the account no longer is", async () => {
    mockGetServerSession.mockResolvedValue(admin);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    await POST(makePostRequest(body));

    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "PENDING" }) })
    );
    expect(prismaMock.brandItem.update).not.toHaveBeenCalled();
  });

  it("rejects a suspended account", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.user.findUnique.mockResolvedValue(
      makeUser({ id: "user-1", bannedAt: new Date("2026-10-20") })
    );

    expect((await POST(makePostRequest(body))).status).toBe(403);
    expect(prismaMock.productComparison.create).not.toHaveBeenCalled();
  });

  it("refuses a note longer than evidence allows, rather than cutting it", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    const res = await POST(makePostRequest({ ...body, note: "x".repeat(5001) }));

    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("note");
    expect(prismaMock.productComparison.create).not.toHaveBeenCalled();
  });

  it("still bounds the store-brand fields", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    const res = await POST(makePostRequest({ ...body, genericProductName: "x".repeat(201) }));

    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("genericProductName");
  });
});
