import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeComparison } from "@/test/fixtures";

const { getServerSession } = vi.hoisted(() => ({ getServerSession: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
const { NotFoundSignal } = vi.hoisted(() => ({ NotFoundSignal: class NotFoundSignal extends Error {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundSignal("NEXT_NOT_FOUND");
  },
}));

import BrandItemPage, { generateMetadata } from "../page";

function hub(overrides: Record<string, unknown> = {}) {
  return {
    ...makeBrandItem(),
    category: { id: "cat-1", name: "Grocery", slug: "grocery", icon: "🛒", comparisonCount: 0 },
    alternatives: [
      {
        ...makeComparison({
          id: "a1",
          slug: "great-value-toasted-oats-vs-cheerios",
          genericProductName: "Great Value Toasted Oats",
          genericBrand: "Great Value",
          genericPrice: 2,
          nameBrandPrice: 4,
        }),
        votes: [{ value: "SAME_QUALITY" }],
      },
    ],
    ...overrides,
  };
}

const params = (slug = "general-mills-cheerios") => ({ params: Promise.resolve({ slug }) });

describe("BrandItemPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists each store brand with one-tap rating and an add link", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);

    render(await BrandItemPage(params()));

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/General Mills Cheerios/);
    expect(screen.getByRole("heading", { name: "Great Value Toasted Oats" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^worth it$/i })).toBeInTheDocument();
    expect(screen.getByText(/early read: 1 of 1 say worth it/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /add it/i })).toHaveAttribute(
      "href",
      "/submit?brandItem=general-mills-cheerios"
    );
  });

  it("never reads the session on the server, so ISR holds", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);
    await BrandItemPage(params());
    await generateMetadata(params());
    expect(getServerSession).not.toHaveBeenCalled();
  });

  it("returns a real 404 for an unknown or unapproved hub", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(null);
    await expect(generateMetadata(params("nope"))).rejects.toBeInstanceOf(NotFoundSignal);

    prismaMock.brandItem.findUnique.mockResolvedValue(hub({ status: "PENDING" }) as never);
    await expect(generateMetadata(params())).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it("is indexable with alternatives and noindex without", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);
    expect((await generateMetadata(params())).robots).toBeUndefined();

    prismaMock.brandItem.findUnique.mockResolvedValue(hub({ alternatives: [] }) as never);
    expect((await generateMetadata(params())).robots).toMatchObject({ index: false });
  });

  it("emits ItemList JSON-LD with no aggregate rating", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);
    const { container } = render(await BrandItemPage(params()));
    const ld = container.querySelector('script[type="application/ld+json"]')?.innerHTML ?? "";
    expect(ld).toContain('"ItemList"');
    expect(ld).not.toContain("aggregateRating");
  });

  it("invites the first store brand when none are listed", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub({ alternatives: [] }) as never);
    render(await BrandItemPage(params()));
    expect(screen.getByText(/no store brands listed yet/i)).toBeInTheDocument();
  });
});

describe("BrandItemPage build-time params", () => {
  // Without generateStaticParams a dynamic segment renders on every request
  // and `revalidate` is ignored. An empty list prerenders nothing at build
  // time (no database reads) and caches each page on its first visit.
  it("declares generateStaticParams with no prerendered paths, so the page is cached", async () => {
    const pageModule = await import("../page");
    expect(typeof pageModule.generateStaticParams).toBe("function");
    await expect(pageModule.generateStaticParams()).resolves.toEqual([]);
  });
});
