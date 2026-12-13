import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { VoteButtons } from "../VoteButtons";

// Mock next-auth/react
vi.mock("next-auth/react", () => ({
  useSession: vi.fn(),
}));

vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));
import { navigateTo } from "@/lib/navigate";
const mockNavigateTo = vi.mocked(navigateTo);

import { useSession } from "next-auth/react";
const mockUseSession = vi.mocked(useSession);

describe("VoteButtons", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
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

  it("shows the buttons to a signed-out reader", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByRole("button", { name: /worked the same/i })).toBeEnabled();
  });

  it("disables the buttons while the session is loading", () => {
    mockUseSession.mockReturnValue({ data: null, status: "loading", update: vi.fn() });
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByRole("button", { name: /worked the same/i })).toBeDisabled();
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

  it("uses shopper wording for grocery", () => {
    render(<VoteButtons comparisonId="cmp-1" variant="grocery" />);
    expect(screen.getByText(/is the store brand worth it/i)).toBeInTheDocument();
    for (const name of [/^worth it$/i, /close enough/i, /stick with brand/i]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("holds a signed-out tap and sends the reader to sign in", () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });

    render(<VoteButtons comparisonId="cmp-1" variant="grocery" />);
    fireEvent.click(screen.getByRole("button", { name: /stick with brand/i }));

    expect(mockFetch).not.toHaveBeenCalled();
    const held = JSON.parse(window.sessionStorage.getItem("gon:pendingVote") ?? "{}");
    expect(held).toMatchObject({ comparisonId: "cmp-1", value: "NOT_WORTH_IT" });
    expect(mockNavigateTo).toHaveBeenCalledTimes(1);
    const target = mockNavigateTo.mock.calls[0][0];
    expect(target.startsWith("/auth/signin?callbackUrl=")).toBe(true);
    expect(decodeURIComponent(target)).toContain("#vote-cmp-1");
    vi.unstubAllGlobals();
  });

  it("casts a vote held from before sign-in and confirms it", async () => {
    window.sessionStorage.setItem(
      "gon:pendingVote",
      JSON.stringify({ comparisonId: "cmp-1", value: "NOT_WORTH_IT", at: Date.now() })
    );
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vote: null }) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" variant="grocery" />);

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/votes",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ comparisonId: "cmp-1", value: "NOT_WORTH_IT" }),
        })
      )
    );
    expect(await screen.findByText(/saved your vote/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem("gon:pendingVote")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("leaves a held vote for a different comparison alone", async () => {
    window.sessionStorage.setItem(
      "gon:pendingVote",
      JSON.stringify({ comparisonId: "other", value: "NOT_WORTH_IT", at: Date.now() })
    );
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vote: null }) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(mockFetch).not.toHaveBeenCalledWith("/api/votes", expect.anything());
    expect(window.sessionStorage.getItem("gon:pendingVote")).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("sends the reader to sign in when the session has expired", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ vote: null }) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: "Unauthorized" }) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /close enough/i }));

    await waitFor(() => expect(mockNavigateTo).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });

  it("asks the reader to slow down when rate limited", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ vote: null }) })
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /close enough/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/slow down/i);
    vi.unstubAllGlobals();
  });

  it("takes the reader's vote from its parent instead of looking it up", () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    const { rerender } = render(
      <VoteButtons comparisonId="cmp-1" variant="grocery" selfLookup={false} initialVote={null} />
    );
    expect(mockFetch).not.toHaveBeenCalled();

    rerender(
      <VoteButtons comparisonId="cmp-1" variant="grocery" selfLookup={false} initialVote="CLOSE_ENOUGH" />
    );
    expect(screen.getByRole("button", { name: /close enough/i })).toHaveAttribute("aria-pressed", "true");
    vi.unstubAllGlobals();
  });
});
