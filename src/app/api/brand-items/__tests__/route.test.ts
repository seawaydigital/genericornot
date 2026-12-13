import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeSession, makeUser } from "@/test/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/rate-limit", () => ({
  submissionLimiter: { check: vi.fn(() => ({ success: true, remaining: 4, resetAt: new Date() })) },
}));

import { getServerSession } from "next-auth";
const mockSession = vi.mocked(getServerSession);

import { GET, POST } from "../route";

const get = (qs: string) => new NextRequest(`http://localhost/api/brand-items?${qs}`);
const post = (body: unknown) =>
  new NextRequest("http://localhost/api/brand-items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const valid = { name: "General Mills Cheerios", brand: "General Mills", size: "18 oz", categoryId: "cat-1" };

describe("GET /api/brand-items", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns nothing for a query under two characters, without querying", async () => {
    mockSession.mockResolvedValue(null);
    const body = await (await GET(get("q=c"))).json();
    expect(body).toEqual({ brandItems: [] });
    expect(prismaMock.brandItem.findMany).not.toHaveBeenCalled();
  });

  it("searches approved items for a signed-out reader", async () => {
    mockSession.mockResolvedValue(null);
    prismaMock.brandItem.findMany.mockResolvedValue([makeBrandItem()] as never);

    const body = await (await GET(get("q=cheer"))).json();

    expect(body.brandItems).toHaveLength(1);
    const args = prismaMock.brandItem.findMany.mock.calls[0][0];
    expect(JSON.stringify(args?.where)).toContain('"status":"APPROVED"');
    expect(JSON.stringify(args?.where)).not.toContain("PENDING");
  });

  it("also finds the signed-in user's own pending items", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);

    await GET(get("q=cheer"));

    const where = JSON.stringify(prismaMock.brandItem.findMany.mock.calls[0][0]?.where);
    expect(where).toContain('"submittedById":"user-1"');
  });

  it("fetches one item by slug, or 404", async () => {
    mockSession.mockResolvedValue(null);
    prismaMock.brandItem.findFirst.mockResolvedValueOnce(makeBrandItem() as never);
    expect((await GET(get("slug=general-mills-cheerios"))).status).toBe(200);

    prismaMock.brandItem.findFirst.mockResolvedValueOnce(null);
    expect((await GET(get("slug=nope"))).status).toBe(404);
  });

  it("bounds the search term", async () => {
    mockSession.mockResolvedValue(null);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);

    await GET(get(`q=${"c".repeat(500)}`));

    const where = JSON.stringify(prismaMock.brandItem.findMany.mock.calls[0][0]?.where);
    expect(where).toContain(`"contains":"${"c".repeat(200)}"`);
    expect(where).not.toContain("c".repeat(201));
  });
});

describe("POST /api/brand-items", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.category.findUnique.mockResolvedValue({ slug: "grocery" } as never);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);
    prismaMock.brandItem.findFirst.mockResolvedValue(null);
    // requireActiveUser reads the account from the database on every write.
    prismaMock.user.findUnique.mockResolvedValue(makeUser() as never);
  });

  it("requires sign-in", async () => {
    mockSession.mockResolvedValue(null);
    expect((await POST(post(valid))).status).toBe(401);
  });

  it("validates required fields", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    const res = await POST(post({ brand: "General Mills" }));
    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("name");
  });

  it("refuses the pharma category", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.category.findUnique.mockResolvedValue({ slug: "health-otc" } as never);
    const res = await POST(post(valid));
    expect(res.status).toBe(400);
    expect(prismaMock.brandItem.create).not.toHaveBeenCalled();
  });

  it("returns the existing item instead of creating a duplicate", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.findMany.mockResolvedValue([makeBrandItem()] as never);

    const res = await POST(post({ ...valid, name: "cheerios" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ duplicate: true, brandItem: { slug: "general-mills-cheerios" } });
    expect(prismaMock.brandItem.create).not.toHaveBeenCalled();
  });

  it("creates a pending item with the brand stripped from the name", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.create.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);

    const res = await POST(post(valid));

    expect(res.status).toBe(201);
    expect(prismaMock.brandItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Cheerios",
          brand: "General Mills",
          size: "18 oz",
          slug: "general-mills-cheerios",
          status: "PENDING",
          submittedById: "user-1",
        }),
      })
    );
  });

  it("approves an admin's item immediately", async () => {
    mockSession.mockResolvedValue(makeSession({ role: "ADMIN" }) as never);
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ role: "ADMIN" }) as never);
    prismaMock.brandItem.create.mockResolvedValue(makeBrandItem() as never);

    await POST(post(valid));

    expect(prismaMock.brandItem.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) })
    );
  });
  // A suspension has to bite immediately, not when the 30-day token expires.
  it("rejects a suspended account", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ bannedAt: new Date("2026-10-20") }) as never);

    const res = await POST(post(valid));

    expect(res.status).toBe(403);
    expect(prismaMock.brandItem.create).not.toHaveBeenCalled();
  });

  // The fast path trusts the database role, not a token minted up to 30 days ago.
  it("keeps an item pending when the token says ADMIN but the account no longer is", async () => {
    mockSession.mockResolvedValue(makeSession({ role: "ADMIN" }) as never);
    prismaMock.brandItem.create.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);

    await POST(post(valid));

    expect(prismaMock.brandItem.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "PENDING" }) })
    );
  });

  it("rejects fields over the length limits", async () => {
    mockSession.mockResolvedValue(makeSession() as never);

    const res = await POST(
      post({ ...valid, name: "x".repeat(201), brand: "b".repeat(101), size: "s".repeat(101) })
    );

    expect(res.status).toBe(400);
    expect(Object.keys((await res.json()).errors).sort()).toEqual(["brand", "name", "size"]);
    expect(prismaMock.brandItem.create).not.toHaveBeenCalled();
  });

  // Two people adding the same new item at once can both see the slug free.
  it("retries with a fresh slug when another submission took it first", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "other" } as never)
      .mockResolvedValueOnce(null);
    prismaMock.brandItem.create
      .mockRejectedValueOnce(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }))
      .mockResolvedValueOnce(makeBrandItem({ slug: "general-mills-cheerios-2" }) as never);

    const res = await POST(post(valid));

    expect(res.status).toBe(201);
    expect(prismaMock.brandItem.create).toHaveBeenCalledTimes(2);
    expect(prismaMock.brandItem.create.mock.calls[1][0].data).toMatchObject({
      slug: "general-mills-cheerios-2",
    });
  });
});
