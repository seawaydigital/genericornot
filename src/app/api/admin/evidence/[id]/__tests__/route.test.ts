import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeSession, makeUser } from "@/test/fixtures";
import { NextRequest } from "next/server";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { revalidatePath } from "next/cache";
const mockRevalidatePath = vi.mocked(revalidatePath);

import { getServerSession } from "next-auth";
const mockGetServerSession = vi.mocked(getServerSession);

import { DELETE } from "../route";

const remove = (id = "ev-1") =>
  DELETE(new NextRequest(`http://localhost/api/admin/evidence/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });

describe("DELETE /api/admin/evidence/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerSession.mockResolvedValue(makeSession({ id: "admin-1", role: "ADMIN" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "admin-1", role: "ADMIN" }));
    prismaMock.evidence.findUnique.mockResolvedValue({
      id: "ev-1",
      comparison: { slug: "kirkland-tuna-vs-bumble-bee-tuna" },
      user: { username: "spammer-123" },
    } as never);
    prismaMock.evidence.delete.mockResolvedValue({} as never);
  });

  it("deletes the evidence", async () => {
    const res = await remove();

    expect(res.status).toBe(200);
    expect(prismaMock.evidence.delete).toHaveBeenCalledWith({ where: { id: "ev-1" } });
  });

  // These pages are served from the ISR cache; without a refresh the removed
  // entry stays visible until the cache next expires.
  it("refreshes every page that showed it", async () => {
    await remove();

    expect(mockRevalidatePath).toHaveBeenCalledWith("/compare/kirkland-tuna-vs-bumble-bee-tuna");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/user/spammer-123");
  });

  it("returns 404 for evidence that does not exist", async () => {
    prismaMock.evidence.findUnique.mockResolvedValue(null);

    const res = await remove("missing");

    expect(res.status).toBe(404);
    expect(prismaMock.evidence.delete).not.toHaveBeenCalled();
  });

  it("forbids a regular user", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ id: "user-1", role: "USER" }));
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ id: "user-1", role: "USER" }));

    const res = await remove();

    expect(res.status).toBe(403);
    expect(prismaMock.evidence.delete).not.toHaveBeenCalled();
  });

  it("returns 401 when not signed in", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const res = await remove();

    expect(res.status).toBe(401);
    expect(prismaMock.evidence.delete).not.toHaveBeenCalled();
  });
});
