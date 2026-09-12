import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";

import sitemap from "../sitemap";

describe("sitemap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.productComparison.findMany.mockResolvedValue([] as never);
    prismaMock.category.findMany.mockResolvedValue([] as never);
  });

  // A page whose answer is "we haven't verified this one yet" has nothing to
  // offer a searcher. Submitting it asks Google to index an admission of
  // ignorance and spends crawl budget that the answerable pages need.
  it("submits only comparisons with a sourced equivalence basis", async () => {
    await sitemap();

    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "APPROVED",
          equivalenceBasis: expect.objectContaining({ not: "UNVERIFIED" }),
        }),
      })
    );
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
