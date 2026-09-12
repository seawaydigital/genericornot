import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { EmptyState } from "../EmptyState";

describe("EmptyState", () => {
  it("renders the title", () => {
    render(<EmptyState title="No comparisons yet" />);
    expect(screen.getByText("No comparisons yet")).toBeInTheDocument();
  });

  it("renders the description when provided", () => {
    render(<EmptyState title="Nothing here" description="Check back soon." />);
    expect(screen.getByText("Check back soon.")).toBeInTheDocument();
  });

  it("omits the description when not provided", () => {
    const { container } = render(<EmptyState title="Nothing here" />);
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });

  it("renders the action as a link", () => {
    render(<EmptyState title="Nothing" action={{ label: "Submit one", href: "/submit" }} />);
    expect(screen.getByRole("link", { name: "Submit one" })).toHaveAttribute("href", "/submit");
  });

  it("omits the action when not provided", () => {
    render(<EmptyState title="Nothing" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("hides the decorative icon from assistive tech", () => {
    const { container } = render(<EmptyState title="Nothing" icon="X" />);
    expect(container.querySelector('[role="img"]')).toHaveAttribute("aria-hidden", "true");
  });

  it("accepts additional className", () => {
    const { container } = render(<EmptyState title="Nothing" className="mt-8" />);
    expect((container.firstChild as HTMLElement).className).toContain("mt-8");
  });
});
