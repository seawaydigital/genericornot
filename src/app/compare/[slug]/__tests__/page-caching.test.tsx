import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";

// React's client build makes `cache()` a no-op; Next's server build memoises
// per request. Swap in a request-scoped memo so the test can observe whether
// the page routes its lookup through cache() at all.
const { requestMemos } = vi.hoisted(() => ({
  requestMemos: new Set<Map<string, unknown>>(),
}));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
      const memo = new Map<string, R>();
      requestMemos.add(memo);
      return (...args: A): R => {
        const key = JSON.stringify(args);
        if (!memo.has(key)) memo.set(key, fn(...args));
        return memo.get(key) as R;
      };
    },
  };
});
// Each test is one "request".
const startNewRequest = () => requestMemos.forEach((m) => m.clear());

const { getServerSession } = vi.hoisted(() => ({
  getServerSession: vi.fn().mockResolvedValue(null),
}));
vi.mock("next-auth", () => ({ getServerSession }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));

const { NotFoundSignal } = vi.hoisted(() => ({
  NotFoundSignal: class NotFoundSignal extends Error {},
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundSignal("NEXT_NOT_FOUND");
  },
}));

import ComparisonPage, { generateMetadata } from "../page";

const approved = {
  id: "cmp-1",
  slug: "kirkland-tuna-vs-bumble-bee-tuna",
  genericProductName: "Kirkland Signature Chunk Light Tuna",
  genericBrand: "Kirkland Signature",
  genericStore: "Costco",
  genericPrice: 2.5,
  nameBrandProductName: "Bumble Bee Chunk Light Tuna",
  nameBrand: "Bumble Bee",
  nameBrandPrice: 3.29,
  verdict: "PENDING",
  confidenceScore: 0,
  totalVotes: 0,
  status: "APPROVED",
  lastVerifiedAt: null,
  flaggedOutdated: false,
  category: { name: "Grocery", icon: "\u{1F6D2}", slug: "grocery" },
  evidence: [],
  votes: [],
  activeIngredient: null,
  strength: null,
  dosageForm: null,
  route: null,
  isPrescription: null,
  equivalenceBasis: "UNVERIFIED",
  equivalenceSource: null,
  equivalenceSourceUrl: null,
  clinicalCaution: null,
};

const params = Promise.resolve({ slug: approved.slug });

describe("ComparisonPage request handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    startNewRequest();
    prismaMock.fdaDrug.findMany.mockResolvedValue([] as never);
  });

  // Reading cookies opts the whole route out of ISR, so every visit would hit
  // the database. The reader's own vote is fetched client-side instead.
  it("does not read the session while rendering, so the page stays cacheable", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(approved as never);

    await ComparisonPage({ params });

    expect(getServerSession).not.toHaveBeenCalled();
    expect(prismaMock.vote.findUnique).not.toHaveBeenCalled();
  });

  it("looks the comparison up once even though metadata and page both need it", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(approved as never);

    await generateMetadata({ params });
    await ComparisonPage({ params });

    expect(prismaMock.productComparison.findUnique).toHaveBeenCalledTimes(1);
  });

  // notFound() thrown from the page body after the loading shell has streamed
  // can only produce a 200. Metadata resolves before the response starts, so
  // throwing there is what makes an unknown slug a real 404.
  it("raises not-found from generateMetadata for an unknown slug", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(null);

    await expect(generateMetadata({ params })).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it("raises not-found from generateMetadata for an unapproved comparison", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue({
      ...approved,
      status: "PENDING",
    } as never);

    await expect(generateMetadata({ params })).rejects.toBeInstanceOf(NotFoundSignal);
  });
});

describe("ComparisonPage build-time params", () => {
  // Without generateStaticParams a dynamic segment renders on every request
  // and `revalidate` is ignored. An empty list prerenders nothing at build
  // time (no database reads) and caches each page on its first visit.
  it("declares generateStaticParams with no prerendered paths, so the page is cached", async () => {
    const pageModule = await import("../page");
    expect(typeof pageModule.generateStaticParams).toBe("function");
    await expect(pageModule.generateStaticParams()).resolves.toEqual([]);
  });
});
