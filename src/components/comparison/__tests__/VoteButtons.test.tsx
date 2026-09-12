import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { VoteButtons } from "../VoteButtons";

// Mock next-auth/react
vi.mock("next-auth/react", () => ({
  useSession: vi.fn(),
}));

import { useSession } from "next-auth/react";
const mockUseSession = vi.mocked(useSession);

describe("VoteButtons", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Authenticated renders look up the reader's vote; default to "none".
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vote: null }) })
    );
    // Default: authenticated
    mockUseSession.mockReturnValue({
      data: { user: { id: "user-1", name: "Test User", role: "USER", username: "test-123" }, expires: "2099-01-01" },
      status: "authenticated",
      update: vi.fn(),
    });
  });

  // Votes no longer answer "is it the same?" — sourced equivalence data does.
  // They answer the question data cannot: how it went for the person using it.
  it("asks about the reader's own experience, not about equivalence", () => {
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByText(/did the generic work for you/i)).toBeInTheDocument();
  });

  it("renders three vote buttons when authenticated", () => {
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByRole("button", { name: /worked the same/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close enough/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /noticed a difference/i })).toBeInTheDocument();
  });

  it("highlights user's current vote when initialVote is set", () => {
    render(<VoteButtons comparisonId="cmp-1" initialVote="SAME_QUALITY" />);
    const sameQualityBtn = screen.getByRole("button", { name: /worked the same/i });
    expect(sameQualityBtn.className).toContain("emerald");
  });

  it("does not highlight other buttons when initialVote is set", () => {
    render(<VoteButtons comparisonId="cmp-1" initialVote="SAME_QUALITY" />);
    const closeEnoughBtn = screen.getByRole("button", { name: /close enough/i });
    expect(closeEnoughBtn.className).not.toContain("amber-500 border-amber");
  });

  it("invites an unauthenticated reader to share their experience", () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: "unauthenticated",
      update: vi.fn(),
    });
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByText(/share your experience/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /worked the same/i })).not.toBeInTheDocument();
  });

  it("invites sharing while the session is loading", () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: "loading",
      update: vi.fn(),
    });
    render(<VoteButtons comparisonId="cmp-1" />);
    // While loading, buttons should not be shown
    expect(screen.queryByRole("button", { name: /worked the same/i })).not.toBeInTheDocument();
  });

  // The page is statically cached, so it cannot know who is reading it. The
  // reader's own vote has to be looked up here, after the session resolves.
  it("loads the signed-in reader's existing vote from GET /api/votes", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ vote: { value: "CLOSE_ENOUGH" } }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /close enough/i })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
    });
    expect(mockFetch).toHaveBeenCalledWith("/api/votes?comparisonId=cmp-1");

    vi.unstubAllGlobals();
  });

  it("does not look up a vote for an unauthenticated reader", () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });

    render(<VoteButtons comparisonId="cmp-1" />);

    expect(mockFetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("leaves every button unpressed when the reader has not voted", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ vote: null }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    for (const name of [/worked the same/i, /close enough/i, /noticed a difference/i]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
    vi.unstubAllGlobals();
  });

  it("calls POST /api/votes on button click", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ vote: { value: "SAME_QUALITY" } }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);
    fireEvent.click(screen.getByRole("button", { name: /worked the same/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/votes",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ comparisonId: "cmp-1", value: "SAME_QUALITY" }),
        })
      );
    });

    vi.unstubAllGlobals();
  });

  it("applies optimistic UI highlight before API resolves", async () => {
    let resolveFetch!: (value: unknown) => void;
    const pendingFetch = new Promise((resolve) => { resolveFetch = resolve; });
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(pendingFetch));

    render(<VoteButtons comparisonId="cmp-1" />);
    fireEvent.click(screen.getByRole("button", { name: /close enough/i }));

    // Optimistic update should be immediate
    const closeEnoughBtn = screen.getByRole("button", { name: /close enough/i });
    expect(closeEnoughBtn.className).toContain("amber");

    // Resolve the fetch
    resolveFetch({ ok: true, json: async () => ({}) });
    vi.unstubAllGlobals();
  });

  it("reverts optimistic UI on API error", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Server error" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);
    fireEvent.click(screen.getByRole("button", { name: /noticed a difference/i }));

    await waitFor(() => {
      const notWorthItBtn = screen.getByRole("button", { name: /noticed a difference/i });
      expect(notWorthItBtn.className).not.toContain("bg-red-500/10");
    });

    vi.unstubAllGlobals();
  });
});
