import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";

/**
 * Suspend or reinstate an account. A suspended account can still sign in and
 * read, but every write route rejects it (see requireActiveUser). With
 * `removeEvidence`, everything the account posted is deleted as well — the
 * one-click cleanup for a spam run.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAdmin();
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  let data: Record<string, unknown>;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { banned, removeEvidence } = data;
  if (typeof banned !== "boolean") {
    return NextResponse.json({ error: "banned must be true or false" }, { status: 400 });
  }

  const { id } = await params;

  if (id === result.user.id) {
    return NextResponse.json({ error: "You can't suspend your own account" }, { status: 400 });
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, username: true },
  });

  if (!target) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  // Demote first. Otherwise two admins could lock each other out.
  if (target.role === "ADMIN") {
    return NextResponse.json({ error: "Admins can't be suspended" }, { status: 400 });
  }

  const user = await prisma.user.update({
    where: { id },
    data: { bannedAt: banned ? new Date() : null },
    select: { id: true, username: true, bannedAt: true },
  });

  if (banned && removeEvidence === true) {
    const posted = await prisma.evidence.findMany({
      where: { userId: id },
      select: { comparison: { select: { slug: true } } },
    });
    await prisma.evidence.deleteMany({ where: { userId: id } });

    for (const slug of new Set(posted.map((e) => e.comparison.slug))) {
      revalidatePath(`/compare/${slug}`);
    }
    revalidatePath("/");
    revalidatePath(`/user/${target.username}`);
  }

  return NextResponse.json({ user });
}
