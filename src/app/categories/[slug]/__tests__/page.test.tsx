import { render } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeCategory, makeComparison } from "@/test/fixtures";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/categories/grocery",
  useSearchParams: () => new URLSearchParams(),
}));

import CategoryPage from "../page";

const render_ = async (searchParams: Record<string, string> = {}) =>
  render(
    await CategoryPage({
      params: Promise.resolve({ slug: "grocery" }),
      searchParams: Promise.resolve(searchParams),
    })
  );

describe("CategoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.category.findUnique.mockResolvedValue({
      ...makeCategory(),
      _count: { comparisons: 1 },
    } as never);
    prismaMock.productComparison.findMany.mockResolvedValue([] as never);
    prismaMock.productComparison.count.mockResolvedValue(0);
    prismaMock.brandItem.findMany.mockResolvedValue([
      {
        ...makeBrandItem(),
        category: { icon: "🛒" },
        alternatives: [{ ...makeComparison({ id: "a1" }), votes: [] }],
      },
    ] as never);
  });

  it("lists brand item hubs for the category", async () => {
    const { container } = await render_();
    expect(container.querySelector('a[href="/item/general-mills-cheerios"]')).not.toBeNull();
    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ categoryId: "cat-1" }) })
    );
  });

  it("lists only comparisons that are not already inside a hub", async () => {
    await render_();
    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ brandItemId: null }) })
    );
  });

  it("shows hubs on the first page only", async () => {
    await render_({ page: "2" });
    expect(prismaMock.brandItem.findMany).not.toHaveBeenCalled();
  });

  it("does not show the empty state when the category has hubs", async () => {
    const { container } = await render_();
    expect(container.textContent).not.toMatch(/does not have any comparisons yet/i);
  });
});

describe("CategoryPage build-time params", () => {
  // Without generateStaticParams a dynamic segment renders on every request
  // and `revalidate` is ignored. An empty list prerenders nothing at build
  // time (no database reads) and caches each page on its first visit.
  it("declares generateStaticParams with no prerendered paths, so the page is cached", async () => {
    const pageModule = await import("../page");
    expect(typeof pageModule.generateStaticParams).toBe("function");
    await expect(pageModule.generateStaticParams()).resolves.toEqual([]);
  });
});
