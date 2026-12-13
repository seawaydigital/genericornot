import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { CategoryFilter } from "@/components/category/CategoryFilter";
import { ProductCard } from "@/components/comparison/ProductCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { getHubCards } from "@/lib/hub-queries";
import Link from "next/link";

export const revalidate = 300;

// A dynamic segment without generateStaticParams renders on every request and
// ignores `revalidate`. Returning no paths prerenders nothing at build time (no
// database reads) and caches each page on its first visit.
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

const PAGE_SIZE = 12;

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ verdict?: string; sort?: string; page?: string }>;
}

async function getCategory(slug: string) {
  try {
    const category = await prisma.category.findUnique({
      where: { slug },
      include: {
        _count: { select: { comparisons: { where: { status: "APPROVED" } } } },
      },
    });
    if (!category) return null;

    // Report what is actually published. The stored comparisonCount is never
    // decremented, so it keeps counting unpublished comparisons.
    return { ...category, comparisonCount: category._count.comparisons };
  } catch {
    return null;
  }
}

async function getComparisons(
  categoryId: string,
  verdict: string | undefined,
  sort: string,
  page: number
) {
  try {
    type OrderBy =
      | { equivalenceBasis: "asc" }
      | { createdAt: "desc" }
      | { genericPrice: "asc" };

    let orderBy: OrderBy;
    if (sort === "newest") {
      orderBy = { createdAt: "desc" };
    } else if (sort === "savings") {
      orderBy = { genericPrice: "asc" };
    } else {
      // Strength of evidence, not vote count — see the enum ordering note in
      // schema.prisma.
      orderBy = { equivalenceBasis: "asc" };
    }

    const where = {
      categoryId,
      status: "APPROVED" as const,
      // Grocery alternatives are listed through their hub card instead.
      brandItemId: null,
      ...(verdict ? { verdict: verdict as "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" | "MIXED" | "PENDING" } : {}),
    };

    const [comparisons, total] = await Promise.all([
      prisma.productComparison.findMany({
        where,
        orderBy,
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: { category: true },
      }),
      prisma.productComparison.count({ where }),
    ]);

    return {
      comparisons: comparisons.map((r) => ({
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
        confidenceScore: r.confidenceScore,
        totalVotes: r.totalVotes,
        category: r.category
          ? { name: r.category.name, icon: r.category.icon }
          : undefined,
      })),
      total,
    };
  } catch {
    return { comparisons: [], total: 0 };
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) {
    return { title: "Category Not Found — GenericOrNot" };
  }
  return {
    title: `${category.name} — GenericOrNot`,
    description: `Browse ${category.comparisonCount} generic vs name-brand comparisons in ${category.name}. Find out which store-brand products are worth buying.`,
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { verdict, sort = "totalVotes", page: pageStr = "1" } = await searchParams;

  const category = await getCategory(slug);
  if (!category) {
    notFound();
  }

  const page = Math.max(1, parseInt(pageStr, 10) || 1);
  const { comparisons, total } = await getComparisons(
    category.id,
    verdict,
    sort,
    page
  );
  // Hubs are few per category, so they are not paginated: page 1 shows them all.
  const hubs = page === 1 ? await getHubCards({ categoryId: category.id }, 120) : [];

  const totalPages = Math.ceil(total / PAGE_SIZE);

  const buildPageUrl = (p: number) => {
    const params = new URLSearchParams();
    if (verdict) params.set("verdict", verdict);
    if (sort && sort !== "totalVotes") params.set("sort", sort);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `?${qs}` : `?`;
  };

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 md:px-6 lg:px-8 py-12">
        {/* Header */}
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center">
              <span className="text-2xl" role="img" aria-label={category.name}>
                {category.icon}
              </span>
            </div>
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">{category.name}</h1>
          </div>
          <p className="text-gray-500 text-sm mt-1 ml-15">
            {category.comparisonCount}{" "}
            {category.comparisonCount === 1 ? "comparison" : "comparisons"}
          </p>
        </div>

        {/* Filters */}
        <div className="mb-8">
          <CategoryFilter currentVerdict={verdict ?? ""} currentSort={sort} />
        </div>

        {/* Price disclaimer */}
        <p className="text-gray-500 text-xs mb-6">
          Prices are community-reported and may vary by location.
        </p>

        {hubs.length > 0 && (
          <section aria-labelledby="brand-items-heading" className="mb-12">
            <h2 id="brand-items-heading" className="mb-4 text-lg font-semibold text-gray-900">
              Name-brand items
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {hubs.map((hub) => (
                <BrandItemCard key={hub.slug} {...hub} />
              ))}
            </div>
          </section>
        )}

        {/* Comparisons grid */}
        {comparisons.length === 0 && hubs.length === 0 ? (
          <div className="py-8">
            <EmptyState
              icon="🔎"
              title="No comparisons found"
              description={
                verdict
                  ? "No comparisons in this category match that verdict yet."
                  : "This category does not have any comparisons yet."
              }
              action={{ label: "Add an item", href: "/submit" }}
            />
            {verdict && (
              <p className="text-gray-500 text-sm mt-3 text-center">
                Try removing the verdict filter or{" "}
                <Link
                  href={`/categories/${slug}`}
                  className="text-[#0d1b4a] hover:text-[#1e3a7a] transition-colors"
                >
                  view all comparisons
                </Link>{" "}
                in this category.
              </p>
            )}
          </div>
        ) : comparisons.length === 0 ? null : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {comparisons.map((comparison) => (
              <ProductCard
                key={comparison.id}
                slug={comparison.slug}
                genericProductName={comparison.genericProductName}
                genericBrand={comparison.genericBrand}
                genericStore={comparison.genericStore}
                genericPrice={comparison.genericPrice}
                nameBrandProductName={comparison.nameBrandProductName}
                nameBrand={comparison.nameBrand}
                nameBrandPrice={comparison.nameBrandPrice}
                verdict={comparison.verdict}
                totalVotes={comparison.totalVotes}
                category={comparison.category}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <nav
            className="mt-12 flex items-center justify-center gap-2"
            aria-label="Pagination"
          >
            {page > 1 && (
              <Link
                href={buildPageUrl(page - 1)}
                className="px-4 py-2 glass rounded-xl text-gray-600 text-sm hover:text-gray-900 hover:border-gray-300 transition-all duration-200"
              >
                &larr; Previous
              </Link>
            )}

            <span className="text-gray-500 text-sm px-2">
              Page {page} of {totalPages}
            </span>

            {page < totalPages && (
              <Link
                href={buildPageUrl(page + 1)}
                className="px-4 py-2 glass rounded-xl text-gray-600 text-sm hover:text-gray-900 hover:border-gray-300 transition-all duration-200"
              >
                Next &rarr;
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
