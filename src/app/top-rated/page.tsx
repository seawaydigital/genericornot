import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { ProductCard } from "@/components/comparison/ProductCard";
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { getHubCards } from "@/lib/hub-queries";

export const revalidate = 120;

export const metadata: Metadata = {
  title: "Top Rated — GenericOrNot",
  description:
    "The store brands shoppers have rated most, and the generics whose equivalence is backed by a source you can check.",
};

async function getMostRated() {
  // Ranked by live Vote rows (summarizeHub tallies them); unrated hubs are left out.
  const hubs = await getHubCards({}, 120);
  return hubs
    .filter((h) => h.totalVotes > 0)
    .sort((a, b) => b.totalVotes - a.totalVotes)
    .slice(0, 12);
}

async function getVerified() {
  try {
    const rows = await prisma.productComparison.findMany({
      // Only pages where we can actually show the evidence.
      where: {
        status: "APPROVED",
        equivalenceBasis: { not: "UNVERIFIED" },
      },
      // EquivalenceBasis is declared strongest-first in schema.prisma, and
      // Postgres orders enums by declaration order — so ascending is
      // strongest-evidence-first. That declaration order is load-bearing.
      orderBy: { equivalenceBasis: "asc" },
      take: 24,
      include: { category: true },
    });
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      genericProductName: r.genericProductName,
      genericBrand: r.genericBrand,
      genericStore: r.genericStore,
      genericPrice: r.genericPrice ? Number(r.genericPrice) : null,
      nameBrandProductName: r.nameBrandProductName,
      nameBrand: r.nameBrand,
      nameBrandPrice: r.nameBrandPrice ? Number(r.nameBrandPrice) : null,
      verdict: r.verdict,
      totalVotes: r.totalVotes,
      category: r.category ? { name: r.category.name, icon: r.category.icon } : undefined,
    }));
  } catch {
    return [];
  }
}

export default async function TopRatedPage() {
  const [mostRated, verified] = await Promise.all([getMostRated(), getVerified()]);

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 md:px-6 lg:px-8 py-12 space-y-16">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Top Rated</h1>
          <p className="mt-2 text-gray-500 text-sm">
            Store brands with the most shopper ratings, and generics whose equivalence is
            backed by a source.
          </p>
        </div>

        <section aria-labelledby="most-rated-heading">
          <h2 id="most-rated-heading" className="mb-6 text-xl font-semibold text-gray-900">
            Most-rated store brands
          </h2>
          {mostRated.length === 0 ? (
            <div className="glass rounded-2xl p-12 text-center">
              <EmptyState
                icon="🛒"
                title="No ratings yet"
                description="Store brands appear here once shoppers rate them. Pick an item and tell us if its store brand is worth it."
                action={{ label: "Browse categories", href: "/categories" }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {mostRated.map((hub) => (
                <BrandItemCard key={hub.slug} {...hub} />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="verified-heading">
          <h2 id="verified-heading" className="mb-6 text-xl font-semibold text-gray-900">
            Verified generics
          </h2>
          {verified.length === 0 ? (
            <div className="glass rounded-2xl p-12 text-center">
              <EmptyState
                icon="📦"
                title="Nothing verified yet"
                description="Comparisons appear here once their equivalence is backed by a source."
                action={{ label: "Add an item", href: "/submit" }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {verified.map((comparison) => (
                <ProductCard key={comparison.id} {...comparison} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
