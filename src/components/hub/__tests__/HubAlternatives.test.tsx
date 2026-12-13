import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { HubAlternatives } from "../HubAlternatives";
import { toAlternativeView } from "@/lib/hub";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { useSession } from "next-auth/react";
const mockUseSession = vi.mocked(useSession);

const view = (id: string, brand: string) =>
  toAlternativeView({
    id,
    slug: `${id}-slug`,
    genericProductName: `${brand} Toasted Oats`,
    genericBrand: brand,
    genericStore: "Walmart",
    genericPrice: 2,
    nameBrand: "General Mills",
    nameBrandPrice: 4,
    equivalenceBasis: "UNVERIFIED",
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    votes: [],
  });

describe("HubAlternatives", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.sessionStorage.clear();
  });

  it("loads the reader's votes for every row in one request", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", role: "USER", username: "u" }, expires: "2099-01-01" },
      status: "authenticated",
      update: vi.fn(),
    } as never);
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ votes: { a2: "CLOSE_ENOUGH" } }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<HubAlternatives alternatives={[view("a1", "Great Value"), view("a2", "Kirkland")]} />);

    await waitFor(() => {
      const pressed = screen
        .getAllByRole("button", { name: /close enough/i })
        .map((b) => b.getAttribute("aria-pressed"));
      expect(pressed).toEqual(["false", "true"]);
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(`/api/votes?comparisonIds=${encodeURIComponent("a1,a2")}`);
    vi.unstubAllGlobals();
  });

  it("does not look anything up for a signed-out reader", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(<HubAlternatives alternatives={[view("a1", "Great Value")]} />);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Great Value Toasted Oats" })).toBeInTheDocument();
    expect(screen.getByText(/no ratings yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /details & evidence/i })).toHaveAttribute("href", "/compare/a1-slug");
    vi.unstubAllGlobals();
  });
});
