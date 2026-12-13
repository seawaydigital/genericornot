import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { useSession } from "next-auth/react";
import { SubmitForm } from "../submit-form";

const mockUseSession = vi.mocked(useSession);

const HEINZ = {
  id: "bi-1",
  slug: "heinz-tomato-ketchup",
  name: "Tomato Ketchup",
  brand: "Heinz",
  size: null,
  categoryId: "cat-1",
  status: "APPROVED",
};

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

function mockApi(comparisonStatus = "PENDING") {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/categories")) {
      return json({ categories: [{ id: "cat-1", name: "Grocery", icon: "🛒", slug: "grocery" }] });
    }
    if (url.startsWith("/api/brand-items?slug=")) return json({ brandItem: HEINZ });
    if (url.startsWith("/api/brand-items?q=")) return json({ brandItems: [] });
    if (url === "/api/brand-items" && init?.method === "POST") return json({ brandItem: HEINZ }, 201);
    if (url === "/api/comparisons") return json({ comparison: { id: "c1", status: comparisonStatus } }, 201);
    return json({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const signedIn = () =>
  mockUseSession.mockReturnValue({
    data: { user: { id: "u1", role: "USER", username: "u" }, expires: "2099-01-01" },
    status: "authenticated",
    update: vi.fn(),
  } as never);

function fillStoreBrand() {
  fireEvent.change(screen.getByLabelText("Store brand"), { target: { value: "Great Value" } });
  fireEvent.change(screen.getByLabelText("Store-brand product name"), {
    target: { value: "Great Value Tomato Ketchup" },
  });
  fireEvent.change(screen.getByLabelText("Store"), { target: { value: "Walmart" } });
  fireEvent.change(screen.getByLabelText("Store-brand price (optional)"), { target: { value: "1.98" } });
}

describe("SubmitForm", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it("sends a signed-out visitor to sign in and back here", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    mockApi();
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);

    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
      "href",
      `/auth/signin?callbackUrl=${encodeURIComponent("/submit?brandItem=heinz-tomato-ketchup")}`
    );
  });

  it("starts at the store-brand step when opened from a hub", async () => {
    signedIn();
    mockApi();
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);

    expect(await screen.findByText("Heinz Tomato Ketchup")).toBeInTheDocument();
    expect(screen.getByLabelText("Store brand")).toBeInTheDocument();
  });

  it("creates a new brand item, then adds a store brand to it", async () => {
    signedIn();
    const fetchMock = mockApi();
    render(<SubmitForm initialBrandItemSlug={null} />);

    fireEvent.change(screen.getByLabelText("Name-brand product"), { target: { value: "Heinz Ketchup" } });
    fireEvent.click(screen.getByRole("button", { name: /can't find it/i }));
    fireEvent.change(screen.getByLabelText("Brand"), { target: { value: "Heinz" } });
    await screen.findByRole("option", { name: /grocery/i });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "cat-1" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await screen.findByLabelText("Store brand");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/brand-items",
      expect.objectContaining({ method: "POST" })
    );

    fillStoreBrand();
    fireEvent.click(screen.getByRole("button", { name: /^submit$/i }));

    expect(await screen.findByText(/submitted for review/i)).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => url === "/api/comparisons");
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      brandItemId: "bi-1",
      genericBrand: "Great Value",
      genericStore: "Walmart",
      genericPrice: 1.98,
    });
  });

  it("says an admin's addition is live and links to it", async () => {
    signedIn();
    mockApi("APPROVED");
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);

    await screen.findByLabelText("Store brand");
    fillStoreBrand();
    fireEvent.click(screen.getByRole("button", { name: /^submit$/i }));

    expect(await screen.findByText(/live now/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /view it/i })).toHaveAttribute("href", "/item/heinz-tomato-ketchup")
    );
  });
});

// The APIs reject anything longer (src/lib/limits.ts); the form should stop
// people while they type instead of failing their submission.
describe("SubmitForm field limits", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it("caps the name-brand search at 200 characters", () => {
    signedIn();
    mockApi();
    render(<SubmitForm initialBrandItemSlug={null} />);

    expect(screen.getByLabelText("Name-brand product")).toHaveAttribute("maxLength", "200");
  });

  it.each([
    ["new-brand", "100"],
    ["new-name", "200"],
    ["new-size", "100"],
  ])("caps the new brand item's %s at %s characters", async (id, max) => {
    signedIn();
    mockApi();
    render(<SubmitForm initialBrandItemSlug={null} />);
    fireEvent.change(screen.getByLabelText("Name-brand product"), { target: { value: "Heinz Ketchup" } });
    fireEvent.click(screen.getByRole("button", { name: /can't find it/i }));

    expect(document.getElementById(id)).toHaveAttribute("maxLength", max);
  });

  it.each([
    ["gen-brand", "100"],
    ["gen-name", "200"],
    ["gen-store", "100"],
    ["note", "5000"],
  ])("caps the store brand's %s at %s characters", async (id, max) => {
    signedIn();
    mockApi();
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);
    await screen.findByLabelText("Store brand");

    expect(document.getElementById(id)).toHaveAttribute("maxLength", max);
  });

  it.each(["gen-price", "brand-price"])("bounds %s to the price the API accepts", async (id) => {
    signedIn();
    mockApi();
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);
    await screen.findByLabelText("Store brand");

    expect(document.getElementById(id)).toHaveAttribute("max", "10000");
  });
});
