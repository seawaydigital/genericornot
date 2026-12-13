import { MetadataRoute } from "next";
import { prisma } from "@/lib/db";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const BASE_URL = "https://genericornot.com";

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    { url: `${BASE_URL}/search`, lastModified: new Date(), changeFrequency: "daily", priority: 0.5 },
  ];

  try {
    const [comparisons, categories, hubs] = await Promise.all([
      // Only pages that answer something: a sourced basis, or five real
      // ratings. totalVotes is a stored counter, which CLAUDE.md allows for
      // filtering; the vote route keeps it in step with Vote rows.
      prisma.productComparison.findMany({
        where: {
          status: "APPROVED",
          OR: [{ equivalenceBasis: { not: "UNVERIFIED" } }, { totalVotes: { gte: 5 } }],
        },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.category.findMany({
        where: { comparisons: { some: { status: "APPROVED" } } },
        select: { slug: true },
      }),
      // A hub with at least one store brand already carries prices and stores.
      prisma.brandItem.findMany({
        where: { status: "APPROVED", alternatives: { some: { status: "APPROVED" } } },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    const hubRoutes: MetadataRoute.Sitemap = hubs.map((h) => ({
      url: `${BASE_URL}/item/${h.slug}`,
      lastModified: h.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    }));

    const comparisonRoutes: MetadataRoute.Sitemap = comparisons.map((c) => ({
      url: `${BASE_URL}/compare/${c.slug}`,
      lastModified: c.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));

    const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
      url: `${BASE_URL}/categories/${cat.slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

    return [...staticRoutes, ...hubRoutes, ...comparisonRoutes, ...categoryRoutes];
  } catch {
    // Return static routes only when DB is unavailable
    return staticRoutes;
  }
}
