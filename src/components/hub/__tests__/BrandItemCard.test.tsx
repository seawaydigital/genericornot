import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { BrandItemCard } from "../BrandItemCard";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

describe("BrandItemCard", () => {
  const base = {
    slug: "general-mills-cheerios",
    name: "Cheerios",
    brand: "General Mills",
    categoryIcon: "🛒",
    alternativeCount: 2,
    bestSavings: 40,
  };

  it("links to the hub and leads with the name brand", () => {
    render(<BrandItemCard {...base} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/item/general-mills-cheerios");
    expect(screen.getByRole("heading", { name: "General Mills Cheerios" })).toBeInTheDocument();
    expect(screen.getByText("2 store brands")).toBeInTheDocument();
    expect(screen.getByText("Save up to 40%")).toBeInTheDocument();
  });

  it("shows the top alternative's community read", () => {
    render(
      <BrandItemCard
        {...base}
        topAlternative={{ brand: "Great Value", read: { kind: "early", total: 3, top: "SAME_QUALITY", topCount: 2 } }}
      />
    );
    expect(screen.getByText("Great Value")).toBeInTheDocument();
    expect(screen.getByText(/early read: 2 of 3 say worth it/i)).toBeInTheDocument();
  });

  it("hides savings that are not savings", () => {
    render(<BrandItemCard {...base} bestSavings={-5} />);
    expect(screen.queryByText(/save up to/i)).not.toBeInTheDocument();
  });
});
