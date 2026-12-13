import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { generateUniqueBrandItemSlug, slugify } from "../slug";
import { slugify as pureSlugify } from "../slugify";

describe("generateUniqueBrandItemSlug", () => {
  beforeEach(() => vi.clearAllMocks());

  it("prefixes the brand when the name does not already carry it", async () => {
    prismaMock.brandItem.findFirst.mockResolvedValue(null);
    await expect(generateUniqueBrandItemSlug("General Mills", "Cheerios")).resolves.toBe(
      "general-mills-cheerios"
    );
  });

  it("does not repeat a brand already in the name", async () => {
    prismaMock.brandItem.findFirst.mockResolvedValue(null);
    await expect(generateUniqueBrandItemSlug("Heinz", "Heinz Tomato Ketchup")).resolves.toBe(
      "heinz-tomato-ketchup"
    );
  });

  it("adds a counter on collision", async () => {
    prismaMock.brandItem.findFirst
      .mockResolvedValueOnce({ id: "taken" } as never)
      .mockResolvedValueOnce(null);
    await expect(generateUniqueBrandItemSlug("Heinz", "Ketchup")).resolves.toBe("heinz-ketchup-2");
  });
});

describe("slugify", () => {
  it("is the same function from both modules", () => {
    expect(slugify).toBe(pureSlugify);
    expect(slugify("A & B")).toBe("a-b");
  });
});
