import Link from "next/link";
import { ProductCard } from "@/components/comparison/ProductCard";
import { EmptyState } from "@/components/ui/EmptyState";

interface TrendingComparison {
  id: string; slug: string;
  genericProductName: string; genericBrand: string; genericStore: string; genericPrice: number | null;
  nameBrandProductName: string; nameBrand: string; nameBrandPrice: number | null;
  verdict: string; confidenceScore: number; totalVotes: number;
  category?: { name: string; icon: string };
}

interface TrendingSectionProps {
  comparisons: TrendingComparison[];
  title?: string;
  viewAllHref?: string;
  limit?: number;
}

export function TrendingSection({
  comparisons,
  title = "Verified Comparisons",
  viewAllHref = "/categories",
  limit = 6,
}: TrendingSectionProps) {
  const top6 = comparisons.slice(0, limit);

  return (
    <section aria-labelledby="trending-heading">
      <div className="flex items-end justify-between mb-8">
        <div className="accent-line">
          <h2 id="trending-heading" className="text-2xl font-semibold text-gray-900 tracking-tight">
            {title}
          </h2>
        </div>
        <Link
          href={viewAllHref}
          className="text-sm text-gray-500 font-medium transition-colors hover:text-gray-600 group"
        >
          View all <span className="inline-block transition-transform group-hover:translate-x-0.5">&rarr;</span>
        </Link>
      </div>

      {top6.length === 0 ? (
        <EmptyState
          icon="🔍"
          title="Nothing verified yet"
          description="Comparisons appear here once their equivalence is backed by a source."
          action={{ label: "Submit a comparison", href: "/submit" }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {top6.map((comparison) => (
            <ProductCard
              key={comparison.id} slug={comparison.slug}
              genericProductName={comparison.genericProductName} genericBrand={comparison.genericBrand}
              genericStore={comparison.genericStore} genericPrice={comparison.genericPrice}
              nameBrandProductName={comparison.nameBrandProductName} nameBrand={comparison.nameBrand}
              nameBrandPrice={comparison.nameBrandPrice} verdict={comparison.verdict}
              totalVotes={comparison.totalVotes} category={comparison.category}
            />
          ))}
        </div>
      )}
    </section>
  );
}
