import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ProductCard } from "../ProductCard";

const baseProps = {
  slug: "kirkland-ibuprofen-vs-advil",
  genericProductName: "Ibuprofen 200mg",
  genericBrand: "Kirkland",
  genericStore: "Costco",
  genericPrice: 8.99,
  nameBrandProductName: "Advil",
  nameBrand: "Pfizer",
  nameBrandPrice: 14.99,
  verdict: "SAME_QUALITY",
  totalVotes: 47,
};

describe("ProductCard", () => {
  it("renders the name brand product name prominently", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText("Advil")).toBeInTheDocument();
  });

  it("renders the name brand manufacturer", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText("Pfizer")).toBeInTheDocument();
  });

  it("renders the name brand price", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText("$14.99")).toBeInTheDocument();
  });

  it("renders generic brand and store info", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText(/Kirkland/)).toBeInTheDocument();
    expect(screen.getByText(/Costco/)).toBeInTheDocument();
  });

  it("reports SAME_QUALITY as lived experience", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText("Worked the same")).toBeInTheDocument();
  });

  it("shows savings percentage for SAME_QUALITY with both prices", () => {
    render(<ProductCard {...baseProps} />);
    // computeSavings(8.99, 14.99) = 40
    expect(screen.getByText("Save 40%")).toBeInTheDocument();
  });

  it("shows vote count", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText(/47 votes/)).toBeInTheDocument();
  });

  it("links to the correct comparison URL", () => {
    render(<ProductCard {...baseProps} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/compare/kirkland-ibuprofen-vs-advil");
  });

  it("renders category icon when provided", () => {
    render(<ProductCard {...baseProps} category={{ name: "Health & Medicine", icon: "💊" }} />);
    expect(screen.getByText("💊")).toBeInTheDocument();
  });

  it("does not show price when nameBrandPrice is null", () => {
    render(<ProductCard {...baseProps} nameBrandPrice={null} />);
    expect(screen.queryByText("$14.99")).not.toBeInTheDocument();
  });

  it("reports NOT_WORTH_IT as a noticed difference", () => {
    render(<ProductCard {...baseProps} verdict="NOT_WORTH_IT" />);
    expect(screen.getByText("Noticed a difference")).toBeInTheDocument();
  });
  it("shows the generic product name, not just the brand and store", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText("Ibuprofen 200mg")).toBeInTheDocument();
  });

  it("shows both prices so the comparison is legible at a glance", () => {
    render(<ProductCard {...baseProps} />);
    expect(screen.getByText("$14.99")).toBeInTheDocument();
    expect(screen.getByText("$8.99")).toBeInTheDocument();
  });

  it("omits the generic price when it is missing", () => {
    render(<ProductCard {...baseProps} genericPrice={null} />);
    expect(screen.queryByText("$8.99")).not.toBeInTheDocument();
  });

  it("uses a singular vote label for a single vote", () => {
    render(<ProductCard {...baseProps} totalVotes={1} />);
    expect(screen.getByText(/\b1 vote\b/)).toBeInTheDocument();
  });
});
