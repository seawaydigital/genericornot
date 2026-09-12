import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { GenericStatusBadge } from "../GenericStatusBadge";

/**
 * This badge reports what people who used the product said — not whether the
 * generic is equivalent. The equivalence answer is sourced and lives in
 * EquivalenceSignal. Labels here are phrased as lived experience so the two
 * signals cannot be mistaken for each other.
 */
describe("GenericStatusBadge", () => {
  it("reports SAME_QUALITY as lived experience, not as a verdict on equivalence", () => {
    render(<GenericStatusBadge verdict="SAME_QUALITY" savings={null} />);
    expect(screen.getByText("Worked the same")).toBeInTheDocument();
  });

  it("renders 'Close enough' for CLOSE_ENOUGH", () => {
    render(<GenericStatusBadge verdict="CLOSE_ENOUGH" savings={null} />);
    expect(screen.getByText("Close enough")).toBeInTheDocument();
  });

  it("reports NOT_WORTH_IT as a noticed difference", () => {
    render(<GenericStatusBadge verdict="NOT_WORTH_IT" savings={null} />);
    expect(screen.getByText("Noticed a difference")).toBeInTheDocument();
  });

  it("renders 'Reports are mixed' for MIXED", () => {
    render(<GenericStatusBadge verdict="MIXED" savings={null} />);
    expect(screen.getByText("Reports are mixed")).toBeInTheDocument();
  });

  // "Awaiting Votes" sat directly under a sourced FDA answer and implied the
  // page had no answer yet. With no reports there is simply nothing to report.
  it("renders no experience badge when nobody has reported", () => {
    render(<GenericStatusBadge verdict="PENDING" savings={null} />);
    expect(screen.queryByText(/awaiting/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/worked the same/i)).not.toBeInTheDocument();
  });

  it("still shows savings when there are no reports", () => {
    render(<GenericStatusBadge verdict="PENDING" savings={40} />);
    expect(screen.getByText("Save 40%")).toBeInTheDocument();
  });

  it("shows savings pill for SAME_QUALITY with savings > 0", () => {
    render(<GenericStatusBadge verdict="SAME_QUALITY" savings={40} />);
    expect(screen.getByText("Save 40%")).toBeInTheDocument();
  });

  it("shows savings pill for CLOSE_ENOUGH with savings > 0", () => {
    render(<GenericStatusBadge verdict="CLOSE_ENOUGH" savings={20} />);
    expect(screen.getByText("Save 20%")).toBeInTheDocument();
  });

  it("does not show savings pill for NOT_WORTH_IT", () => {
    render(<GenericStatusBadge verdict="NOT_WORTH_IT" savings={30} />);
    expect(screen.queryByText(/Save/)).not.toBeInTheDocument();
  });

  it("does not show savings pill when savings is null", () => {
    render(<GenericStatusBadge verdict="SAME_QUALITY" savings={null} />);
    expect(screen.queryByText(/Save/)).not.toBeInTheDocument();
  });

  it("does not show savings pill when savings is 0", () => {
    render(<GenericStatusBadge verdict="SAME_QUALITY" savings={0} />);
    expect(screen.queryByText(/Save/)).not.toBeInTheDocument();
  });

  it("renders ✓ icon for SAME_QUALITY", () => {
    render(<GenericStatusBadge verdict="SAME_QUALITY" savings={null} />);
    expect(screen.getByText("✓")).toBeInTheDocument();
  });

  it("renders ✗ icon for NOT_WORTH_IT", () => {
    render(<GenericStatusBadge verdict="NOT_WORTH_IT" savings={null} />);
    expect(screen.getByText("✗")).toBeInTheDocument();
  });

  it("renders no badge for an unknown verdict rather than guessing", () => {
    render(<GenericStatusBadge verdict="UNKNOWN_VERDICT" savings={null} />);
    expect(screen.queryByText(/worked the same|close enough|mixed/i)).not.toBeInTheDocument();
  });
});
