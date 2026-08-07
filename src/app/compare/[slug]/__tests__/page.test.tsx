import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn().mockResolvedValue(null),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
  signIn: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ authOptions: {} }));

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

import ComparisonPage, { generateMetadata } from "../page";

/**
 * A comparison carrying a stale denormalised counter (totalVotes: 312) with no
 * corresponding Vote rows — exactly the state the seed script used to produce.
 */
function comparisonWithStaleCounter(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp-1",
    slug: "kirkland-tuna-vs-bumble-bee-tuna",
    genericProductName: "Kirkland Signature Chunk Light Tuna",
    genericBrand: "Kirkland Signature",
    genericStore: "Costco",
    genericPrice: 2.5,
    nameBrandProductName: "Bumble Bee Chunk Light Tuna",
    nameBrand: "Bumble Bee",
    nameBrandPrice: 3.29,
    verdict: "SAME_QUALITY",
    confidenceScore: 89,
    totalVotes: 312,
    status: "APPROVED",
    lastVerifiedAt: null,
    flaggedOutdated: false,
    category: { name: "Grocery", icon: "\u{1F6D2}", slug: "grocery" },
    evidence: [],
    votes: [],
    ...overrides,
  };
}

describe("ComparisonPage vote integrity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not display vote counts synthesised from the verdict", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const jsx = await ComparisonPage({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });
    const { container } = render(jsx);
    const text = container.textContent ?? "";

    // 312 votes at the SAME_QUALITY distribution would synthesise 218/62/32.
    expect(text).not.toContain("218");
    expect(text).not.toContain("62");
    expect(text).not.toContain("32");
  });

  it("does not present the stale counter as a vote total", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const jsx = await ComparisonPage({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });
    const { container } = render(jsx);

    expect(container.textContent ?? "").not.toContain("312");
  });

  it("does not claim the stale vote count in the indexable meta description", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });

    expect(meta.description ?? "").not.toContain("312");
  });

  it("reports counts backed by real Vote rows", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        votes: [
          { value: "SAME_QUALITY" },
          { value: "SAME_QUALITY" },
          { value: "NOT_WORTH_IT" },
        ],
      }) as never
    );

    const jsx = await ComparisonPage({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });
    const { container } = render(jsx);
    const text = container.textContent ?? "";

    expect(text).toContain("3");
    expect(text).not.toContain("312");
  });
});
