import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeComparison } from "@/test/fixtures";
import { getHubCards } from "../hub-queries";

describe("getHubCards", () => {
  beforeEach(() => vi.clearAllMocks());

  it("only lists approved hubs that have an approved alternative", async () => {
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);
    await getHubCards({ categoryId: "cat-1" }, 10);

    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          categoryId: "cat-1",
          status: "APPROVED",
          alternatives: { some: { status: "APPROVED" } },
        },
        take: 10,
      })
    );
  });

  it("summarises rows into cards", async () => {
    prismaMock.brandItem.findMany.mockResolvedValue([
      {
        ...makeBrandItem(),
        category: { icon: "🛒" },
        alternatives: [{ ...makeComparison({ id: "a1" }), votes: [{ value: "SAME_QUALITY" }] }],
      },
    ] as never);

    const cards = await getHubCards({}, 10);

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ slug: "general-mills-cheerios", alternativeCount: 1, totalVotes: 1 });
  });

  it("returns nothing when the database is unavailable", async () => {
    prismaMock.brandItem.findMany.mockRejectedValue(new Error("down") as never);
    await expect(getHubCards({}, 10)).resolves.toEqual([]);
  });
});
