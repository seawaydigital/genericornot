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

import { PATCH } from "../route";

const update = (id: string, body: unknown) =>
  PATCH(
    new NextRequest(`http://localhost/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );

const accounts: Record<string, ReturnType<typeof makeUser>> = {
  "admin-1": makeUser({ id: "admin-1", username: "andrew-1", role: "ADMIN" }),
  "admin-2": makeUser({ id: "admin-2", username: "other-admin", role: "ADMIN" }),
  "user-9": makeUser({ id: "user-9", username: "spammer-123", role: "USER" }),
};

describe("PATCH /api/admin/users/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerSession.mockResolvedValue(makeSession({ id: "admin-1", role: "ADMIN" }));
    prismaMock.user.findUnique.mockImplementation((async (args: { where: { id: string } }) =>
      accounts[args.where.id] ?? null) as never);
    prismaMock.user.update.mockImplementation((async (args: {
      where: { id: string };
      data: { bannedAt: Date | null };
    }) => ({
      id: args.where.id,
      username: accounts[args.where.id]?.username,
      bannedAt: args.data.bannedAt,
    })) as never);
    prismaMock.evidence.findMany.mockResolvedValue([
      { comparison: { slug: "a-vs-b" } },
      { comparison: { slug: "a-vs-b" } },
      { comparison: { slug: "c-vs-d" } },
    ] as never);
    prismaMock.evidence.deleteMany.mockResolvedValue({ count: 3 });
  });

  it("suspends an account", async () => {
    const res = await update("user-9", { banned: true });

    expect(res.status).toBe(200);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-9" }, data: { bannedAt: expect.any(Date) } })
    );
  });

  it("lifts a suspension", async () => {
    await update("user-9", { banned: false });

    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-9" }, data: { bannedAt: null } })
    );
  });

  it("leaves the account's evidence up unless asked to remove it", async () => {
    await update("user-9", { banned: true });

    expect(prismaMock.evidence.deleteMany).not.toHaveBeenCalled();
  });

  it("can remove everything the account posted", async () => {
    await update("user-9", { banned: true, removeEvidence: true });

    expect(prismaMock.evidence.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-9" } });
  });

  it("refreshes each page the removed evidence appeared on", async () => {
    await update("user-9", { banned: true, removeEvidence: true });

    expect(mockRevalidatePath).toHaveBeenCalledWith("/compare/a-vs-b");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/compare/c-vs-d");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/user/spammer-123");
  });

  // Admins are demoted first (scripts/promote-admin.ts in reverse), so one
  // admin can never lock another out from the dashboard.
  it("refuses to suspend an admin", async () => {
    const res = await update("admin-2", { banned: true });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("refuses to suspend your own account", async () => {
    const res = await update("admin-1", { banned: true });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("requires an explicit banned flag", async () => {
    const res = await update("user-9", {});

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown account", async () => {
    const res = await update("nobody", { banned: true });

    expect(res.status).toBe(404);
  });

  it("forbids a regular user", async () => {
    mockGetServerSession.mockResolvedValue(makeSession({ id: "user-9", role: "USER" }));

    const res = await update("user-9", { banned: false });

    expect(res.status).toBe(403);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});
