import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { ModerationPanel, type ModerationEvidence } from "../ModerationPanel";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const spammer = { id: "user-9", username: "spammer-123", banned: false, isAdmin: false };

const ENTRIES: ModerationEvidence[] = [
  {
    id: "ev-1",
    title: "Buy cheap pills",
    content: "Visit spam.example for deals",
    url: "https://spam.example",
    createdAt: "2026-10-24T10:00:00.000Z",
    user: spammer,
    comparison: { slug: "a-vs-b", genericProductName: "Store Tuna", nameBrandProductName: "Bumble Bee Tuna" },
  },
  {
    id: "ev-2",
    title: "More spam",
    content: "Click here",
    url: null,
    createdAt: "2026-10-24T09:00:00.000Z",
    user: spammer,
    comparison: { slug: "c-vs-d", genericProductName: "Store Cola", nameBrandProductName: "Coca-Cola" },
  },
  {
    id: "ev-3",
    title: "Same plant",
    content: "Both are made at the same facility.",
    url: null,
    createdAt: "2026-10-23T09:00:00.000Z",
    user: { id: "user-2", username: "alice-1", banned: false, isAdmin: false },
    comparison: { slug: "a-vs-b", genericProductName: "Store Tuna", nameBrandProductName: "Bumble Bee Tuna" },
  },
];

const ok = (body: unknown) => ({ ok: true, json: async () => body });

function entry(title: string): HTMLElement {
  return screen.getByText(title).closest("li") as HTMLElement;
}

function suspendedSection(): HTMLElement {
  return screen.getByRole("region", { name: /suspended accounts/i });
}

describe("ModerationPanel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists recent evidence with its author and comparison", () => {
    render(<ModerationPanel initialEvidence={ENTRIES} initialSuspended={[]} />);

    const first = entry("Buy cheap pills");
    expect(within(first).getByText(/@spammer-123/)).toBeInTheDocument();
    expect(within(first).getByRole("link", { name: /store tuna vs bumble bee tuna/i })).toHaveAttribute(
      "href",
      "/compare/a-vs-b"
    );
  });

  it("deletes an entry and drops it from the list", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ deleted: "ev-1" })));
    render(<ModerationPanel initialEvidence={ENTRIES} initialSuspended={[]} />);

    fireEvent.click(within(entry("Buy cheap pills")).getByRole("button", { name: /^delete$/i }));

    await waitFor(() => expect(screen.queryByText("Buy cheap pills")).not.toBeInTheDocument());
    expect(screen.getByText("More spam")).toBeInTheDocument();
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "/api/admin/evidence/ev-1",
      expect.objectContaining({ method: "DELETE" })
    );
  });

  it("keeps the entry and shows the error when deletion fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "Forbidden" }) })
    );
    render(<ModerationPanel initialEvidence={ENTRIES} initialSuspended={[]} />);

    fireEvent.click(within(entry("Buy cheap pills")).getByRole("button", { name: /^delete$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden");
    expect(screen.getByText("Buy cheap pills")).toBeInTheDocument();
  });

  it("asks before suspending an author", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ModerationPanel initialEvidence={ENTRIES} initialSuspended={[]} />);

    fireEvent.click(within(entry("Buy cheap pills")).getByRole("button", { name: /suspend author/i }));

    expect(screen.getByRole("button", { name: /suspend only/i })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("suspends an author, keeps their evidence, and lists the account", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        ok({ user: { id: "user-9", username: "spammer-123", bannedAt: "2026-10-25T00:00:00.000Z" } })
      )
    );
    render(<ModerationPanel initialEvidence={ENTRIES} initialSuspended={[]} />);

    fireEvent.click(within(entry("Buy cheap pills")).getByRole("button", { name: /suspend author/i }));
    fireEvent.click(screen.getByRole("button", { name: /suspend only/i }));

    await waitFor(() =>
      expect(within(suspendedSection()).getByText("@spammer-123")).toBeInTheDocument()
    );
    expect(screen.getByText("Buy cheap pills")).toBeInTheDocument();
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "/api/admin/users/user-9",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ banned: true, removeEvidence: false }),
      })
    );
  });

  it("can suspend an author and remove everything they posted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        ok({ user: { id: "user-9", username: "spammer-123", bannedAt: "2026-10-25T00:00:00.000Z" } })
      )
    );
    render(<ModerationPanel initialEvidence={ENTRIES} initialSuspended={[]} />);

    fireEvent.click(within(entry("Buy cheap pills")).getByRole("button", { name: /suspend author/i }));
    fireEvent.click(screen.getByRole("button", { name: /suspend and remove/i }));

    await waitFor(() => expect(screen.queryByText("Buy cheap pills")).not.toBeInTheDocument());
    expect(screen.queryByText("More spam")).not.toBeInTheDocument();
    expect(screen.getByText("Same plant")).toBeInTheDocument();
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "/api/admin/users/user-9",
      expect.objectContaining({ body: JSON.stringify({ banned: true, removeEvidence: true }) })
    );
  });

  // The API refuses to suspend admins; offering the button would only fail.
  it("does not offer to suspend an admin", () => {
    const adminEntry = { ...ENTRIES[2], user: { ...ENTRIES[2].user, isAdmin: true } };
    render(<ModerationPanel initialEvidence={[adminEntry]} initialSuspended={[]} />);

    expect(within(entry("Same plant")).queryByRole("button", { name: /suspend author/i })).toBeNull();
    expect(within(entry("Same plant")).getByRole("button", { name: /^delete$/i })).toBeInTheDocument();
  });

  it("lifts a suspension", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(ok({ user: { id: "user-9", username: "spammer-123", bannedAt: null } }))
    );
    render(
      <ModerationPanel
        initialEvidence={[]}
        initialSuspended={[{ id: "user-9", username: "spammer-123", bannedAt: "2026-10-20T00:00:00.000Z" }]}
      />
    );

    fireEvent.click(within(suspendedSection()).getByRole("button", { name: /unsuspend/i }));

    await waitFor(() => expect(screen.queryByText("@spammer-123")).not.toBeInTheDocument());
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "/api/admin/users/user-9",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ banned: false }) })
    );
  });

  it("says so when there is nothing to review", () => {
    render(<ModerationPanel initialEvidence={[]} initialSuspended={[]} />);

    expect(screen.getByText(/no evidence yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no suspended accounts/i)).toBeInTheDocument();
  });
});
