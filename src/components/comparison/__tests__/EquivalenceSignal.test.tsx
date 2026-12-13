import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { EquivalenceSignal } from "../EquivalenceSignal";
import type { EquivalenceResult } from "@/lib/equivalence";

function result(overrides: Partial<EquivalenceResult> = {}): EquivalenceResult {
  return {
    basis: "REGULATORY_BIOEQUIVALENT",
    headline: "The FDA rates these as bioequivalent to Lipitor",
    detail: "Made by TEVA and APOTEX. Available in 10MG and 20MG.",
    sourceUrl: "https://www.accessdata.fda.gov/scripts/cder/ob/index.cfm",
    caution: null,
    ...overrides,
  };
}

describe("EquivalenceSignal", () => {
  it("leads with the answer", () => {
    render(<EquivalenceSignal result={result()} />);
    expect(
      screen.getByText(/the fda rates these as bioequivalent/i)
    ).toBeInTheDocument();
  });

  it("shows the supporting detail", () => {
    render(<EquivalenceSignal result={result()} />);
    expect(screen.getByText(/made by TEVA and APOTEX/i)).toBeInTheDocument();
  });

  it("links the citation so the claim can be checked", () => {
    render(<EquivalenceSignal result={result()} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", expect.stringContaining("fda.gov"));
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("omits the citation link when there is no source to point at", () => {
    render(<EquivalenceSignal result={result({ sourceUrl: null })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("names the source rather than asserting on its own authority", () => {
    render(<EquivalenceSignal result={result()} />);
    expect(screen.getByText(/FDA Orange Book/i)).toBeInTheDocument();
  });

  // An unverified page must look unverified. Hiding the signal would let the
  // page read as though it had an answer when it does not.
  it("states plainly when nothing has been verified", () => {
    render(
      <EquivalenceSignal
        result={result({
          basis: "UNVERIFIED",
          headline: "We haven't verified this one yet",
          detail: null,
          sourceUrl: null,
        })}
      />
    );
    expect(screen.getByText(/haven't verified/i)).toBeInTheDocument();
  });

  it("marks a DIFFERS result as a warning rather than a neutral fact", () => {
    const { container } = render(
      <EquivalenceSignal
        result={result({
          basis: "DIFFERS",
          headline: "This is not the same product as Aunt Jemima",
          detail: "Real maple syrup vs corn-syrup table syrup.",
          sourceUrl: null,
        })}
      />
    );
    expect(container.querySelector(".bg-red-50, .text-red-700")).toBeTruthy();
  });

  it("does not render a clinical caution here", () => {
    // Cautions are their own prominent block, not a footnote on the badge.
    const { container } = render(
      <EquivalenceSignal result={result({ caution: "Narrow therapeutic index." })} />
    );
    expect(container.textContent).not.toContain("Narrow therapeutic index.");
  });
});
