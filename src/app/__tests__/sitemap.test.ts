import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";

import sitemap from "../sitemap";

describe("sitemap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.productComparison.findMany.mockResolvedValue([] as never);
    prismaMock.category.findMany.mockResolvedValue([] as never);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);
  });

  // A page whose answer is "we haven't verified this one yet" has nothing to
  // offer a searcher. Submitting it asks Google to index an admission of
  // ignorance and spends crawl budget that the answerable pages need.
  // A page with neither a sourced answer nor five real ratings has nothing to
  // offer a searcher; it stays out so crawl budget goes to pages that do.
  it("submits comparisons with a sourced basis or five real votes", async () => {
    await sitemap();

    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "APPROVED",
          OR: [{ equivalenceBasis: { not: "UNVERIFIED" } }, { totalVotes: { gte: 5 } }],
        },
      })
    );
  });

  it("submits approved hubs that list at least one store brand", async () => {
    prismaMock.brandItem.findMany.mockResolvedValue([
      { slug: "general-mills-cheerios", updatedAt: new Date("2026-10-01") },
    ] as never);

    const routes = await sitemap();

    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "APPROVED", alternatives: { some: { status: "APPROVED" } } },
      })
    );
    expect(routes.map((r) => r.url)).toContain("https://genericornot.com/item/general-mills-cheerios");
  });

  it("lists only categories that have something published", async () => {
    await sitemap();

    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          comparisons: expect.objectContaining({
            some: expect.objectContaining({ status: "APPROVED" }),
          }),
        }),
      })
    );
  });

  it("always includes the homepage even with an empty database", async () => {
    const routes = await sitemap();
    expect(routes.map((r) => r.url)).toContain("https://genericornot.com");
  });

  it("falls back to static routes when the database is unreachable", async () => {
    prismaMock.productComparison.findMany.mockRejectedValue(
      new Error("connection refused") as never
    );

    const routes = await sitemap();
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.map((r) => r.url)).toContain("https://genericornot.com");
  });
});
