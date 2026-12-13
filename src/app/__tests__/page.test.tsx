import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    productComparison: { findMany: vi.fn().mockResolvedValue([]) },
    category: { findMany: vi.fn().mockResolvedValue([]) },
    evidence: { findMany: vi.fn().mockResolvedValue([]) },
    brandItem: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  usePathname: vi.fn(() => "/"),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import Home from "../page";
import { prisma } from "@/lib/db";

const hubRow = (slug: string, votes: number) => ({
  slug,
  name: slug,
  brand: "Brand",
  category: { icon: "🛒" },
  alternatives: [
    {
      id: `${slug}-a`,
      slug: `${slug}-a`,
      genericProductName: "Store",
      genericBrand: "Store",
      genericStore: "Walmart",
      genericPrice: 1,
      nameBrand: "Brand",
      nameBrandPrice: 2,
      equivalenceBasis: "UNVERIFIED",
      equivalenceSource: null,
      equivalenceSourceUrl: null,
      votes: Array.from({ length: votes }, () => ({ value: "SAME_QUALITY" })),
    },
  ],
});

describe("Homepage", () => {
  beforeEach(() => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([] as never);
  });

  it("asks the shopper's question", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/is the store brand/i);
  });

  it("suggests groceries", async () => {
    const { container } = render(await Home());
    expect(container.textContent).toMatch(/ketchup/i);
    expect(container.textContent).not.toMatch(/ibuprofen/i);
  });

  it("renders the search bar", async () => {
    render(await Home());
    expect(screen.getByRole("search")).toBeInTheDocument();
  });

  it("shows recently added brand items as hub cards", async () => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([hubRow("heinz-ketchup", 0)] as never);
    const { container } = render(await Home());
    expect(screen.getByRole("heading", { name: /recently added/i })).toBeInTheDocument();
    expect(container.querySelector('a[href="/item/heinz-ketchup"]')).not.toBeNull();
  });

  it("does not headline a most-rated section when nothing has votes", async () => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([hubRow("heinz-ketchup", 0)] as never);
    render(await Home());
    expect(screen.queryByRole("heading", { name: /most rated/i })).not.toBeInTheDocument();
  });

  it("shows most-rated brand items once real votes exist", async () => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([
      hubRow("quiet", 0),
      hubRow("popular", 3),
    ] as never);
    render(await Home());
    expect(screen.getByRole("heading", { name: /most rated/i })).toBeInTheDocument();
  });

  it("keeps a pharmacy section for FDA-verified generics", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { name: /pharmacy/i })).toBeInTheDocument();
  });

  it("counts published comparisons rather than a stale stored counter", async () => {
    vi.mocked(prisma.category.findMany).mockResolvedValueOnce([
      { id: "c1", name: "Grocery", slug: "grocery", icon: "🛒", comparisonCount: 33, _count: { comparisons: 2 } },
    ] as never);
    const { container } = render(await Home());
    expect(container.textContent).not.toContain("33");
  });

  it("renders categories and recent contributions", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { name: /browse by category/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /recent contributions/i })).toBeInTheDocument();
  });
});
