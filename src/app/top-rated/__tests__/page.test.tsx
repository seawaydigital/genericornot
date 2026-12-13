import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeComparison } from "@/test/fixtures";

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

import TopRatedPage from "../page";

describe("TopRatedPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.productComparison.findMany.mockResolvedValue([] as never);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);
  });

  // confidenceScore is a vote-derived number that is 0 everywhere until real
  // votes accumulate, so ranking by it ordered the page arbitrarily and called
  // the result "top rated". Strength of evidence is knowable on day one.
  it("ranks by strength of evidence, not by vote-derived confidence", async () => {
    render(await TopRatedPage());

    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: expect.objectContaining({ equivalenceBasis: "asc" }),
      })
    );
  });

  it("only lists comparisons that have a sourced basis", async () => {
    render(await TopRatedPage());

    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          equivalenceBasis: expect.objectContaining({ not: "UNVERIFIED" }),
        }),
      })
    );
  });

  it("ranks store brands by real ratings and leaves out unrated ones", async () => {
    const hub = (slug: string, votes: number) => ({
      ...makeBrandItem({ slug }),
      category: { icon: "🛒" },
      alternatives: [
        {
          ...makeComparison({ id: `${slug}-a` }),
          votes: Array.from({ length: votes }, () => ({ value: "SAME_QUALITY" })),
        },
      ],
    });
    prismaMock.brandItem.findMany.mockResolvedValue([hub("unrated", 0), hub("rated", 2)] as never);

    const { container } = render(await TopRatedPage());

    expect(screen.getByRole("heading", { name: /most-rated store brands/i })).toBeInTheDocument();
    expect(container.querySelector('a[href="/item/rated"]')).not.toBeNull();
    expect(container.querySelector('a[href="/item/unrated"]')).toBeNull();
  });

  it("says plainly when nobody has rated anything yet", async () => {
    const { container } = render(await TopRatedPage());
    expect(container.textContent ?? "").toMatch(/no ratings yet/i);
  });

  it("keeps a verified generics section", async () => {
    render(await TopRatedPage());
    expect(screen.getByRole("heading", { name: /verified generics/i })).toBeInTheDocument();
  });

  it("makes no claim about confidence scores or consensus", async () => {
    const { container } = render(await TopRatedPage());

    expect(container.textContent ?? "").not.toMatch(/confidence score/i);
    expect(container.textContent ?? "").not.toMatch(/community consensus/i);
  });

  it("shows an honest empty state before anything is verified", async () => {
    const { container } = render(await TopRatedPage());
    expect(container.textContent ?? "").toMatch(/nothing verified yet/i);
  });
});
