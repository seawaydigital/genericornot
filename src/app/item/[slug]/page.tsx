import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getHub } from "@/lib/hub-queries";
import { rankAlternatives, toAlternativeView } from "@/lib/hub";
import { brandedName, getHubJsonLd, getHubMetadata, serializeJsonLd } from "@/lib/seo";
import { ProductIcon } from "@/components/ui/ProductIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { HubAlternatives } from "@/components/hub/HubAlternatives";

// Like the comparison page, this must never read cookies or headers: doing so
// opts the route out of ISR. Readers' own votes load client-side.
export const revalidate = 60;

// A dynamic segment without generateStaticParams renders on every request and
// ignores `revalidate`. Returning no paths prerenders nothing at build time (no
// database reads) and caches each page on its first visit.
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function loadHub(slug: string) {
  const hub = await getHub(slug);
  // Also raised from generateMetadata, which resolves before the response
  // starts streaming — otherwise a missing hub could only ever be a soft 404.
  if (!hub || hub.status !== "APPROVED") notFound();
  return { hub, alternatives: rankAlternatives(hub.alternatives.map(toAlternativeView)) };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { hub, alternatives } = await loadHub(slug);
  const metadata = getHubMetadata(hub, alternatives);
  // A hub with no store brands has nothing to offer a searcher yet.
  return alternatives.length === 0
    ? { ...metadata, robots: { index: false, follow: true } }
    : metadata;
}

export default async function BrandItemPage({ params }: PageProps) {
  const { slug } = await params;
  const { hub, alternatives } = await loadHub(slug);
  const display = brandedName(hub.brand, hub.name);
  const jsonLd = getHubJsonLd(hub, alternatives);
  const addHref = `/submit?brandItem=${encodeURIComponent(hub.slug)}`;
  const count = alternatives.length;

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <div className="mx-auto max-w-3xl px-4 md:px-6 py-12 space-y-8">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
            <li>
              <Link href="/" className="transition-colors hover:text-gray-900">
                Home
              </Link>
            </li>
            <li aria-hidden="true" className="text-gray-300">
              /
            </li>
            <li>
              <Link
                href={`/categories/${hub.category.slug}`}
                className="transition-colors hover:text-gray-900"
              >
                {hub.category.name}
              </Link>
            </li>
            <li aria-hidden="true" className="text-gray-300">
              /
            </li>
            <li aria-current="page" className="max-w-[16rem] truncate text-gray-700">
              {display}
            </li>
          </ol>
        </nav>

        <header className="flex items-start gap-4">
          <ProductIcon icon={hub.category.icon} brandName={hub.brand} size="lg" className="shrink-0" />
          <div className="min-w-0">
            <p className="text-sm text-gray-600">
              {hub.brand}
              {hub.size ? ` · ${hub.size}` : ""}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[#0d1b4a]">
              Is store-brand {display} <span className="font-serif italic">worth it?</span>
            </h1>
            <p className="mt-2 text-gray-600">
              {count === 0
                ? "No store-brand versions listed yet."
                : `${count} store-brand version${count === 1 ? "" : "s"}, rated by shoppers.`}
            </p>
          </div>
        </header>

        {count === 0 ? (
          <EmptyState
            icon="🛒"
            title="No store brands listed yet"
            description={`Know a store-brand version of ${display}? Add it and be the first to rate it.`}
            action={{ label: "Add a store brand", href: addHref }}
          />
        ) : (
          <>
            <HubAlternatives alternatives={alternatives} />
            <p className="text-sm text-gray-600">
              Know another store version?{" "}
              <Link href={addHref} className="font-medium text-[#0d1b4a] hover:underline">
                Add it &rarr;
              </Link>
            </p>
          </>
        )}

        <p className="text-xs text-gray-500">
          Prices are community-reported and may vary by location.
        </p>
      </div>
    </div>
  );
}
