import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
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
    activeIngredient: null,
    strength: null,
    dosageForm: null,
    route: null,
    isPrescription: null,
    equivalenceBasis: "UNVERIFIED",
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    clinicalCaution: null,
    ...overrides,
  };
}

function fdaRow(overrides: Record<string, unknown> = {}) {
  return {
    activeIngredient: "ATORVASTATIN CALCIUM",
    strength: "10MG",
    dosageForm: "TABLET",
    route: "ORAL",
    teCode: "AB",
    abRating: "AB",
    rld: false,
    applicant: "TEVA",
    tradeName: null,
    marketingStatus: "Prescription",
    ...overrides,
  };
}

describe("ComparisonPage equivalence answer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.fdaDrug.findMany.mockResolvedValue([] as never);
  });

  async function renderPage(slug = "kirkland-tuna-vs-bumble-bee-tuna") {
    const jsx = await ComparisonPage({ params: Promise.resolve({ slug }) });
    return render(jsx);
  }

  it("leads with the FDA answer for a drug with rated generics", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        nameBrand: "Lipitor",
        activeIngredient: "ATORVASTATIN CALCIUM",
        isPrescription: true,
      }) as never
    );
    prismaMock.fdaDrug.findMany.mockResolvedValue([fdaRow()] as never);

    const { container } = await renderPage();

    expect(container.textContent).toMatch(/FDA rates these as bioequivalent/i);
  });

  it("warns on a narrow therapeutic index drug even though it is AB-rated", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        nameBrand: "Synthroid",
        activeIngredient: "LEVOTHYROXINE SODIUM",
        isPrescription: true,
      }) as never
    );
    prismaMock.fdaDrug.findMany.mockResolvedValue([
      fdaRow({ activeIngredient: "LEVOTHYROXINE SODIUM", applicant: "MYLAN" }),
    ] as never);

    const { container } = await renderPage();

    expect(container.textContent).toMatch(/narrow therapeutic index/i);
    expect(container.textContent).toMatch(/before you switch/i);
  });

  it("disclaims medical advice on drug pages", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        activeIngredient: "ATORVASTATIN CALCIUM",
        isPrescription: true,
      }) as never
    );

    const { container } = await renderPage();

    expect(container.textContent).toMatch(/not medical advice/i);
  });

  it("does not disclaim medical advice on a non-drug comparison", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const { container } = await renderPage();

    expect(container.textContent).not.toMatch(/not medical advice/i);
  });

  it("renders a non-pharma comparison without claiming an answer", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const { container } = await renderPage();

    expect(container.textContent).toMatch(/haven't verified/i);
  });

  it("looks up FDA rows by active ingredient, not by a foreign key", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        activeIngredient: "ATORVASTATIN CALCIUM",
        isPrescription: true,
      }) as never
    );

    await renderPage();

    expect(prismaMock.fdaDrug.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ activeIngredient: "ATORVASTATIN CALCIUM" }),
      })
    );
  });

  it("does not query FDA data for a comparison with no active ingredient", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    await renderPage();

    expect(prismaMock.fdaDrug.findMany).not.toHaveBeenCalled();
  });
});

describe("ComparisonPage vote integrity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.fdaDrug.findMany.mockResolvedValue([] as never);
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

  // Keeping it out of the sitemap is not enough — Google still indexes what it
  // finds by link. A page with no answer should say so in its robots directive.
  it("asks search engines not to index a comparison with no sourced answer", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });

    expect(meta.robots).toMatchObject({ index: false });
  });

  it("allows indexing once the answer is sourced", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        activeIngredient: "ATORVASTATIN CALCIUM",
        equivalenceBasis: "REGULATORY_BIOEQUIVALENT",
      }) as never
    );

    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });

    expect(meta.robots).toBeUndefined();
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

describe("ComparisonPage structured data", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.fdaDrug.findMany.mockResolvedValue([] as never);
  });

  // Submitted names reach the JSON-LD script verbatim. In the server-rendered
  // HTML a raw "</script>" there ends the element, and whatever follows runs
  // as markup for every visitor once the submission is approved.
  const hostileName = "Tuna</script><img src=x onerror=alert(1)>";

  async function serverHtml() {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({ nameBrandProductName: hostileName }) as never
    );
    const jsx = await ComparisonPage({
      params: Promise.resolve({ slug: "kirkland-tuna-vs-bumble-bee-tuna" }),
    });
    return renderToStaticMarkup(jsx);
  }

  it("does not let a submitted name break out of the JSON-LD script", async () => {
    expect(await serverHtml()).not.toContain("<img src=x onerror=alert(1)>");
  });

  it("still publishes the submitted name intact in the JSON-LD", async () => {
    const html = await serverHtml();
    const body = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];

    expect(JSON.parse(body ?? "null")).toMatchObject({ name: hostileName });
  });
});
