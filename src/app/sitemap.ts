import { MetadataRoute } from "next";
import { prisma } from "@/lib/db";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const BASE_URL = "https://genericornot.com";

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${BASE_URL}/search`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.5,
    },
  ];

  try {
    const [comparisons, categories] = await Promise.all([
      // Only submit pages that answer something. A comparison whose basis is
      // UNVERIFIED renders "we haven't verified this one yet" — indexing that
      // spends crawl budget the answerable pages need.
      prisma.productComparison.findMany({
        where: {
          status: "APPROVED",
          equivalenceBasis: { not: "UNVERIFIED" },
        },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.category.findMany({
        where: { comparisons: { some: { status: "APPROVED" } } },
        select: { slug: true },
      }),
    ]);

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

    return [...staticRoutes, ...comparisonRoutes, ...categoryRoutes];
  } catch {
    // Return static routes only when DB is unavailable
    return staticRoutes;
  }
}
