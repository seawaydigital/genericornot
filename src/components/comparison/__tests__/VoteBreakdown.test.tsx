import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { VoteBreakdown } from "../VoteBreakdown";

describe("VoteBreakdown", () => {
  it("renders percentage labels for each category", () => {
    render(
      <VoteBreakdown
        sameQuality={6}
        closeEnough={3}
        notWorthIt={1}
        totalVotes={10}
      />
    );
    expect(screen.getByText(/worked the same/i)).toBeInTheDocument();
    expect(screen.getByText(/close enough/i)).toBeInTheDocument();
    expect(screen.getByText(/noticed a difference/i)).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(screen.getByText("30%")).toBeInTheDocument();
    expect(screen.getByText("10%")).toBeInTheDocument();
  });

  it("renders correct percentages", () => {
    render(
      <VoteBreakdown
        sameQuality={2}
        closeEnough={2}
        notWorthIt={1}
        totalVotes={5}
      />
    );
    // 2/5 = 40% for both same quality and close enough — use getAllByText
    const fortyPct = screen.getAllByText("40%");
    expect(fortyPct).toHaveLength(2);
    expect(screen.getByText("20%")).toBeInTheDocument();
  });

  // With nothing reported there is no distribution to show. Rendering 0%/0%/0%
  // against an empty bar reads as a measured result rather than an absence of
  // data, so the component says so in words instead.
  it("shows an explicit empty state when nothing has been reported", () => {
    render(
      <VoteBreakdown
        sameQuality={0}
        closeEnough={0}
        notWorthIt={0}
        totalVotes={0}
      />
    );
    expect(screen.getByText(/no reports yet/i)).toBeInTheDocument();
    expect(screen.queryAllByText("0%")).toHaveLength(0);
  });

  it("handles 0 votes without crashing (no division by zero)", () => {
    expect(() =>
      render(
        <VoteBreakdown
          sameQuality={0}
          closeEnough={0}
          notWorthIt={0}
          totalVotes={0}
        />
      )
    ).not.toThrow();
  });

  it("renders stacked bar with colored segments for non-zero votes", () => {
    const { container } = render(
      <VoteBreakdown
        sameQuality={5}
        closeEnough={3}
        notWorthIt={2}
        totalVotes={10}
      />
    );
    const emeraldSegment = container.querySelector(".bg-emerald-500");
    const amberSegment = container.querySelector(".bg-amber-500");
    const redSegment = container.querySelector(".bg-red-500");
    expect(emeraldSegment).toBeInTheDocument();
    expect(amberSegment).toBeInTheDocument();
    expect(redSegment).toBeInTheDocument();
  });
});
