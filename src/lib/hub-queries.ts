import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { summarizeHub, type HubCardData } from "@/lib/hub";

const approvedAlternatives = {
  where: { status: "APPROVED" as const },
  include: { votes: { select: { value: true } } },
  orderBy: { createdAt: "asc" as const },
};

/** One hub with its approved alternatives. cache() dedupes metadata + page. */
export const getHub = cache(async function getHub(slug: string) {
  try {
    return await prisma.brandItem.findUnique({
      where: { slug },
      include: { category: true, alternatives: approvedAlternatives },
    });
  } catch {
    return null;
  }
});

/** Cards for listings: approved hubs with at least one approved alternative. */
export async function getHubCards(
  where: Prisma.BrandItemWhereInput,
  take: number
): Promise<HubCardData[]> {
  try {
    const rows = await prisma.brandItem.findMany({
      where: { ...where, status: "APPROVED", alternatives: { some: { status: "APPROVED" } } },
      orderBy: { createdAt: "desc" },
      take,
      include: { category: { select: { icon: true } }, alternatives: approvedAlternatives },
    });
    return rows.map(summarizeHub);
  } catch {
    return [];
  }
}
