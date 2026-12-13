import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { SubmissionQueue } from "@/components/admin/SubmissionQueue";
import { ModerationPanel } from "@/components/admin/ModerationPanel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Dashboard — GenericOrNot",
};

async function getPending() {
  try {
    return await Promise.all([
      prisma.productComparison.findMany({
        where: { status: "PENDING" },
        include: {
          submittedBy: { select: { name: true, username: true } },
          category: { select: { name: true, icon: true } },
          brandItem: { select: { id: true, name: true, brand: true, status: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.brandItem.findMany({
        where: { status: "PENDING" },
        include: {
          submittedBy: { select: { name: true, username: true } },
          category: { select: { name: true, icon: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);
  } catch {
    return [[], []] as const;
  }
}

// Evidence publishes immediately, so the dashboard shows the latest for review.
async function getRecentEvidence() {
  try {
    return await prisma.evidence.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        title: true,
        content: true,
        url: true,
        createdAt: true,
        user: { select: { id: true, username: true, role: true, bannedAt: true } },
        comparison: {
          select: { slug: true, genericProductName: true, nameBrandProductName: true },
        },
      },
    });
  } catch {
    return [];
  }
}

async function getSuspendedAccounts() {
  try {
    return await prisma.user.findMany({
      where: { bannedAt: { not: null } },
      orderBy: { bannedAt: "desc" },
      select: { id: true, username: true, bannedAt: true },
    });
  } catch {
    return [];
  }
}

export default async function AdminPage() {
  // The database role, not the one copied into the 30-day session token.
  const result = await requireAdmin();
  if ("error" in result) {
    redirect("/");
  }

  const [[pending, pendingItems], recentEvidence, suspendedAccounts] = await Promise.all([
    getPending(),
    getRecentEvidence(),
    getSuspendedAccounts(),
  ]);

  // Serialize for client component (Decimal -> null-safe number)
  const comparisons = pending.map((c) => ({
    id: c.id,
    genericProductName: c.genericProductName,
    genericBrand: c.genericBrand,
    genericStore: c.genericStore,
    nameBrandProductName: c.nameBrandProductName,
    nameBrand: c.nameBrand,
    createdAt: c.createdAt.toISOString(),
    category: c.category ?? null,
    submittedBy: c.submittedBy ?? null,
    brandItem: c.brandItem ?? null,
  }));

  const brandItems = pendingItems.map((b) => ({
    id: b.id,
    name: b.name,
    brand: b.brand,
    size: b.size,
    createdAt: b.createdAt.toISOString(),
    category: b.category ?? null,
    submittedBy: b.submittedBy ?? null,
  }));
  const total = pending.length + brandItems.length;

  const evidence = recentEvidence.map((e) => ({
    id: e.id,
    title: e.title,
    content: e.content,
    url: e.url,
    createdAt: e.createdAt.toISOString(),
    user: {
      id: e.user.id,
      username: e.user.username,
      banned: e.user.bannedAt !== null,
      isAdmin: e.user.role === "ADMIN",
    },
    comparison: e.comparison,
  }));

  const suspended = suspendedAccounts.map((u) => ({
    id: u.id,
    username: u.username,
    bannedAt: (u.bannedAt as Date).toISOString(),
  }));

  return (
    <div className="mx-auto max-w-3xl px-4 md:px-6 py-10 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Admin Dashboard</h1>
        <p className="text-gray-500 text-sm">
          {total === 0
            ? "No pending submissions."
            : `${total} submission${total !== 1 ? "s" : ""} awaiting review.`}
        </p>
      </div>

      <section>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Pending Submissions</h2>
        <SubmissionQueue initialComparisons={comparisons} initialBrandItems={brandItems} />
      </section>

      <ModerationPanel initialEvidence={evidence} initialSuspended={suspended} />
    </div>
  );
}
