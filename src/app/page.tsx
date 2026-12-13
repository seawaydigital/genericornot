import { prisma } from "@/lib/db";
import { SearchBar } from "@/components/layout/SearchBar";
import { TrendingSection } from "@/components/home/TrendingSection";
import { CategoryGrid } from "@/components/category/CategoryGrid";
import { RecentActivity } from "@/components/home/RecentActivity";
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { getHubCards } from "@/lib/hub-queries";
import { POPULAR_SEARCHES } from "@/lib/popular-searches";
import { PHARMA_CATEGORY_SLUGS } from "@/lib/integrity";
import Link from "next/link";
import type { HubCardData } from "@/lib/hub";

export const revalidate = 120;

async function getPharmacyComparisons() {
  try {
    const rows = await prisma.productComparison.findMany({
      where: {
        status: "APPROVED",
        equivalenceBasis: { not: "UNVERIFIED" },
        category: { slug: { in: [...PHARMA_CATEGORY_SLUGS] } },
      },
      // Ranking by totalVotes ordered this arbitrarily while every count was
      // zero. EquivalenceBasis is declared strongest-first, so ascending puts
      // the best-evidenced comparisons at the top from day one.
      orderBy: { equivalenceBasis: "asc" },
      take: 3,
      include: { category: true },
    });
    return rows.map((r) => ({
      id: r.id, slug: r.slug,
      genericProductName: r.genericProductName, genericBrand: r.genericBrand,
      genericStore: r.genericStore, genericPrice: r.genericPrice ? Number(r.genericPrice) : null,
      nameBrandProductName: r.nameBrandProductName, nameBrand: r.nameBrand,
      nameBrandPrice: r.nameBrandPrice ? Number(r.nameBrandPrice) : null,
      verdict: r.verdict, confidenceScore: r.confidenceScore, totalVotes: r.totalVotes,
      category: r.category ? { name: r.category.name, icon: r.category.icon } : undefined,
    }));
  } catch { return []; }
}

async function getCategories() {
  try {
    // Count published comparisons live. The stored comparisonCount is
    // incremented on approval and never decremented, so it outlives
    // unpublishing and keeps advertising pages that are no longer on the site.
    const rows = await prisma.category.findMany({
      include: {
        _count: { select: { comparisons: { where: { status: "APPROVED" } } } },
      },
    });
    return rows
      .map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        icon: r.icon,
        comparisonCount: r._count.comparisons,
      }))
      .filter((r) => r.comparisonCount > 0)
      .sort((a, b) => b.comparisonCount - a.comparisonCount);
  } catch { return []; }
}

async function getRecentEvidence() {
  try {
    const rows = await prisma.evidence.findMany({
      orderBy: { createdAt: "desc" }, take: 5,
      include: { comparison: { select: { slug: true, genericProductName: true, nameBrandProductName: true } } },
    });
    return rows.map((r) => ({ id: r.id, title: r.title, type: r.type, createdAt: r.createdAt, comparison: r.comparison }));
  } catch { return []; }
}

async function getRecentComparisons() {
  try {
    return await prisma.productComparison.findMany({
      where: { status: "APPROVED" }, orderBy: { createdAt: "desc" }, take: 5,
      select: { id: true, slug: true, genericProductName: true, nameBrandProductName: true, createdAt: true },
    });
  } catch { return []; }
}

async function getHubSections(): Promise<{ recent: HubCardData[]; mostRated: HubCardData[] }> {
  // Newest 60 is plenty at launch; most-rated is derived from live Vote rows.
  const hubs = await getHubCards({}, 60);
  const mostRated = hubs
    .filter((h) => h.totalVotes > 0)
    .sort((a, b) => b.totalVotes - a.totalVotes)
    .slice(0, 6);
  return { recent: hubs.slice(0, 8), mostRated };
}

function HubGrid({ id, title, hubs }: { id: string; title: string; hubs: HubCardData[] }) {
  return (
    <section aria-labelledby={id}>
      <div className="accent-line">
        <h2 id={id} className="text-2xl font-semibold text-gray-900 tracking-tight">
          {title}
        </h2>
      </div>
      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {hubs.map((hub) => (
          <BrandItemCard key={hub.slug} {...hub} />
        ))}
      </div>
    </section>
  );
}

export default async function Home() {
  const [pharmacy, categories, recentEvidence, recentComparisons, hubs] = await Promise.all([
    getPharmacyComparisons(),
    getCategories(),
    getRecentEvidence(),
    getRecentComparisons(),
    getHubSections(),
  ]);

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden py-24 sm:py-32 px-4 md:px-6 lg:px-8">
        <div className="absolute inset-0 gradient-mesh pointer-events-none" />
        <div className="relative mx-auto max-w-3xl text-center">
          <h1 className="animate-fade-up text-4xl font-bold tracking-tight text-[#0d1b4a] sm:text-5xl md:text-6xl">
            Is the store brand <span className="font-serif italic">worth it?</span>
          </h1>
          <p className="animate-fade-up delay-100 mt-6 text-lg text-gray-500 max-w-2xl mx-auto leading-relaxed">
            Look up a name-brand grocery item and see which store brands shoppers say
            are worth buying — and which to skip.
          </p>

          <div className="animate-fade-up delay-200 mt-10 max-w-xl mx-auto">
            <SearchBar popular={POPULAR_SEARCHES} />
          </div>

          <div className="animate-fade-up delay-300 mt-10 flex flex-wrap items-center justify-center gap-6 text-sm text-gray-500">
            <span>
              <span className="text-[#0d1b4a] font-semibold">
                {categories.reduce((sum, c) => sum + c.comparisonCount, 0)}
              </span>{" "}
              store brands listed
            </span>
            <span className="h-3 w-px bg-gray-200" aria-hidden="true" />
            <Link
              href="/submit"
              className="text-[#0d1b4a] hover:text-[#1e3a7a] font-medium transition-colors"
            >
              Add an item &rarr;
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 md:px-6 lg:px-8 pb-24 space-y-24">
        {hubs.mostRated.length > 0 && (
          <HubGrid id="most-rated-heading" title="Most Rated" hubs={hubs.mostRated} />
        )}
        {hubs.recent.length > 0 && (
          <HubGrid id="recent-items-heading" title="Recently Added" hubs={hubs.recent} />
        )}

        <CategoryGrid categories={categories} />

        <TrendingSection
          comparisons={pharmacy}
          title="Pharmacy: FDA-Verified Generics"
          viewAllHref={`/categories/${PHARMA_CATEGORY_SLUGS[0]}`}
          limit={3}
        />

        <RecentActivity evidence={recentEvidence} comparisons={recentComparisons} />
      </div>
    </div>
  );
}
