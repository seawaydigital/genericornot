import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeSession, makeUser } from "@/test/fixtures";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
const mockGetServerSession = vi.mocked(getServerSession);

import AdminPage from "../page";

const evidenceRow = {
  id: "ev-1",
  title: "Buy cheap pills",
  content: "Visit spam.example",
  url: "https://spam.example",
  createdAt: new Date("2026-10-24T10:00:00Z"),
  user: { id: "user-9", username: "spammer-123", role: "USER", bannedAt: null },
  comparison: { slug: "a-vs-b", genericProductName: "Store Tuna", nameBrandProductName: "Bumble Bee Tuna" },
};

describe("AdminPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerSession.mockResolvedValue(makeSession({ id: "admin-1", role: "ADMIN" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "admin-1", role: "ADMIN" }));
    prismaMock.productComparison.findMany.mockResolvedValue([]);
    prismaMock.brandItem.findMany.mockResolvedValue([]);
    prismaMock.evidence.findMany.mockResolvedValue([evidenceRow] as never);
    prismaMock.user.findMany.mockResolvedValue([]);
  });

  // The page used to trust the role inside the 30-day session token.
  it("sends a demoted admin home even though their token still says ADMIN", async () => {
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "admin-1", role: "USER" }));

    await expect(AdminPage()).rejects.toThrow("NEXT_REDIRECT");
    expect(vi.mocked(redirect)).toHaveBeenCalledWith("/");
  });

  it("shows recent evidence for review", async () => {
    render(await AdminPage());

    expect(screen.getByText("Buy cheap pills")).toBeInTheDocument();
    expect(screen.getByText(/@spammer-123/)).toBeInTheDocument();
  });

  it("lists suspended accounts", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "user-7", username: "banned-777", bannedAt: new Date("2026-10-20T00:00:00Z") },
    ] as never);

    render(await AdminPage());

    expect(screen.getByRole("region", { name: /suspended accounts/i })).toHaveTextContent("@banned-777");
  });
});
