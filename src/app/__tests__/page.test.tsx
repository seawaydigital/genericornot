import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

// Mock Prisma so the server component never tries to connect to a database
vi.mock("@/lib/db", () => ({
  prisma: {
    productComparison: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    category: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    evidence: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  usePathname: vi.fn(() => "/"),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import Home from "../page";

describe("Homepage cold-start behaviour", () => {
  // The suggested searches shipped as groceries and household goods. Those
  // comparisons have no sourced equivalence basis and are unpublished, so
  // every suggestion led to an empty results page.
  it("suggests searches that actually resolve to published pages", async () => {
    const { container } = render(await Home());
    const text = container.textContent ?? "";

    expect(text).not.toMatch(/paper towels/i);
    expect(text).not.toMatch(/olive oil/i);
    expect(text).not.toMatch(/cereal/i);
  });

  it("suggests drugs, which is what the site can answer", async () => {
    const { container } = render(await Home());
    expect(container.textContent ?? "").toMatch(/ibuprofen/i);
  });

  it("does not headline a vote-ranked section when nothing has votes", async () => {
    const { container } = render(await Home());
    expect(container.textContent ?? "").not.toMatch(/trending/i);
  });

  // comparisonCount is incremented on approval and never decremented, so it
  // survives unpublishing and keeps advertising comparisons that are no longer
  // on the site. Counts shown to a reader must come from published rows.
  it("counts published comparisons rather than a stale stored counter", async () => {
    const { prisma } = await import("@/lib/db");
    vi.mocked(prisma.category.findMany).mockResolvedValueOnce([
      {
        id: "c1",
        name: "Health & OTC",
        slug: "health-otc",
        icon: "\u{1F48A}",
        comparisonCount: 33,
        _count: { comparisons: 2 },
      },
    ] as never);

    const { container } = render(await Home());
    const text = container.textContent ?? "";

    expect(text).not.toContain("33");
    expect(text).toContain("2");
  });

  it("features comparisons by strength of evidence, not by vote count", async () => {
    const { prisma } = await import("@/lib/db");
    await Home();

    const calls = vi.mocked(prisma.productComparison.findMany).mock.calls;
    const orderings = calls.map((call) => JSON.stringify(call[0]?.orderBy ?? {}));

    expect(orderings.some((o) => o.includes("equivalenceBasis"))).toBe(true);
    expect(orderings.some((o) => o.includes("totalVotes"))).toBe(false);
  });
});

describe("Homepage", () => {
  it("renders the hero heading", async () => {
    // Home is an async server component — await it to get the JSX
    const jsx = await Home();
    render(jsx);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("renders the hero tagline", async () => {
    const jsx = await Home();
    render(jsx);
    expect(screen.getByText(/is the generic version/i)).toBeInTheDocument();
  });

  it("renders the search bar", async () => {
    const jsx = await Home();
    render(jsx);
    expect(screen.getByRole("search")).toBeInTheDocument();
  });

  it("renders the verified comparisons heading", async () => {
    const jsx = await Home();
    render(jsx);
    expect(screen.getByRole("heading", { name: /verified comparisons/i })).toBeInTheDocument();
  });

  it("renders categories section heading", async () => {
    const jsx = await Home();
    render(jsx);
    expect(screen.getByRole("heading", { name: /browse by category/i })).toBeInTheDocument();
  });

  it("renders recent contributions heading", async () => {
    const jsx = await Home();
    render(jsx);
    expect(screen.getByRole("heading", { name: /recent contributions/i })).toBeInTheDocument();
  });
});
