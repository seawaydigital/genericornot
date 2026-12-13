import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { computeSavings, computeVerdict, tallyVotes } from "@/lib/verdict";
import { resolveEquivalence } from "@/lib/equivalence";
import { brandedName, getComparisonMetadata, getComparisonJsonLd, serializeJsonLd } from "@/lib/seo";
import { EquivalenceSignal } from "@/components/comparison/EquivalenceSignal";
import { ClinicalCaution, MedicalDisclaimer } from "@/components/comparison/ClinicalCaution";
import { BrandHero } from "@/components/comparison/BrandHero";
import { GenericAlternative } from "@/components/comparison/GenericAlternative";
import { QuickFacts } from "@/components/comparison/QuickFacts";
import { EvidenceList } from "@/components/comparison/EvidenceList";
import { VoteButtons } from "@/components/comparison/VoteButtons";
import { VoteBreakdown } from "@/components/comparison/VoteBreakdown";
import { EvidenceForm } from "@/components/comparison/EvidenceForm";

// This page must never read cookies or headers: doing so opts the route out
// of ISR and every visit would hit the database. The reader's own vote is
// loaded client-side by VoteButtons for that reason.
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

// generateMetadata and the page body both need the row; cache() dedupes the
// lookup within a request.
const getComparison = cache(async function getComparison(slug: string) {
  try {
    const comparison = await prisma.productComparison.findUnique({
      where: { slug },
      include: {
        category: true,
        brandItem: { select: { slug: true, name: true, brand: true, status: true } },
        evidence: {
          include: { user: { select: { username: true } } },
          orderBy: { createdAt: "desc" },
        },
        votes: {
          select: { value: true },
        },
      },
    });
    return comparison;
  } catch {
    return null;
  }
});

/**
 * Fetch every FDA row for this molecule.
 *
 * Matched on activeIngredient rather than a foreign key, because a comparison
 * is a brand<->molecule pair: "is atorvastatin the same as Lipitor" covers
 * every strength, form, and manufacturer at once. Reading through instead of
 * caching an AB rating means the monthly Orange Book refresh needs no
 * invalidation pass.
 */
async function getFdaDrugs(activeIngredient: string | null) {
  if (!activeIngredient) return [];

  try {
    return await prisma.fdaDrug.findMany({
      where: { activeIngredient },
      select: {
        activeIngredient: true,
        strength: true,
        dosageForm: true,
        route: true,
        teCode: true,
        abRating: true,
        rld: true,
        applicant: true,
        tradeName: true,
        marketingStatus: true,
      },
    });
  } catch {
    // A missing equivalence signal is a degraded page, not a broken one.
    return [];
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const comparison = await getComparison(slug);

  // Thrown here rather than only in the page body: metadata resolves before
  // the response starts, so the 404 status actually reaches the client. Once
  // the loading shell has streamed, a later notFound() can only yield a 200.
  if (!comparison || comparison.status !== "APPROVED") {
    notFound();
  }

  // Recompute from real Vote rows so the indexed description can never quote a
  // stale or fabricated denormalised counter.
  const live = computeVerdict(tallyVotes(comparison.votes));

  const metadata = getComparisonMetadata({
    ...comparison,
    genericPrice: comparison.genericPrice ? Number(comparison.genericPrice) : null,
    nameBrandPrice: comparison.nameBrandPrice ? Number(comparison.nameBrandPrice) : null,
    verdict: live.verdict,
    confidenceScore: live.confidenceScore,
    totalVotes: live.totalVotes,
  });

  // Excluding these from the sitemap is not enough — search engines index what
  // they reach by link. A page whose answer is "we haven't verified this yet"
  // should not be offered as a search result at all.
  //
  // Read from the stored basis rather than resolving live: generateMetadata
  // would otherwise repeat the FdaDrug query on every request purely to decide
  // a robots directive, and the generator keeps the column current.
  const hasSourcedAnswer =
    comparison.activeIngredient !== null ||
    comparison.equivalenceBasis !== "UNVERIFIED";

  // Grocery has no sourced answer to give, but five real ratings are one.
  const hasCommunityAnswer = live.totalVotes >= 5;

  if (!hasSourcedAnswer && !hasCommunityAnswer) {
    return { ...metadata, robots: { index: false, follow: true } };
  }

  return metadata;
}

export default async function ComparisonPage({ params }: PageProps) {
  const { slug } = await params;
  const comparison = await getComparison(slug);

  if (!comparison || comparison.status !== "APPROVED") {
    notFound();
  }

  const genericPrice = comparison.genericPrice ? Number(comparison.genericPrice) : null;
  const nameBrandPrice = comparison.nameBrandPrice ? Number(comparison.nameBrandPrice) : null;
  const savings = computeSavings(genericPrice, nameBrandPrice);

  // Everything shown to the reader is derived from real Vote rows. The
  // denormalised verdict/confidenceScore/totalVotes columns exist only to make
  // list queries sortable, and are never trusted for display — if they ever
  // drift from the rows, the rows win.
  const voteCounts = tallyVotes(comparison.votes);
  const live = computeVerdict(voteCounts);

  // Layer 1: the sourced answer. Available with zero votes, which is what lets
  // a freshly generated page be worth landing on.
  const fdaDrugs = await getFdaDrugs(comparison.activeIngredient);
  const equivalence = resolveEquivalence(comparison, fdaDrugs);
  const isPharma = comparison.activeIngredient !== null;
  const hub = comparison.brandItem?.status === "APPROVED" ? comparison.brandItem : null;
  const hubName = hub ? brandedName(hub.brand, hub.name) : null;

  const evidence = comparison.evidence.map((e) => ({
    id: e.id,
    type: e.type,
    title: e.title,
    content: e.content,
    url: e.url ?? null,
    confidence: e.confidence,
    createdAt: e.createdAt,
    user: { username: e.user.username },
  }));

  const jsonLd = getComparisonJsonLd({
    ...comparison,
    genericPrice: genericPrice,
    nameBrandPrice: nameBrandPrice,
    verdict: live.verdict,
    confidenceScore: live.confidenceScore,
    totalVotes: live.totalVotes,
  });

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <div className="mx-auto max-w-6xl px-4 md:px-6 py-12">
        <nav aria-label="Breadcrumb" className="mb-6">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
            <li>
              <Link href="/" className="transition-colors hover:text-gray-900">
                Home
              </Link>
            </li>
            {comparison.category && (
              <>
                <li aria-hidden="true" className="text-gray-300">
                  /
                </li>
                <li>
                  <Link
                    href={`/categories/${comparison.category.slug}`}
                    className="transition-colors hover:text-gray-900"
                  >
                    {comparison.category.name}
                  </Link>
                </li>
              </>
            )}
            {hub && (
              <>
                <li aria-hidden="true" className="text-gray-300">
                  /
                </li>
                <li>
                  <Link href={`/item/${hub.slug}`} className="transition-colors hover:text-gray-900">
                    {hubName}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden="true" className="text-gray-300">
              /
            </li>
            <li aria-current="page" className="max-w-[16rem] truncate text-gray-700">
              {comparison.nameBrandProductName}
            </li>
          </ol>
        </nav>

        {hub && (
          <p className="mb-6">
            <Link
              href={`/item/${hub.slug}`}
              className="text-sm font-medium text-[#0d1b4a] hover:underline"
            >
              &larr; All {hubName} store brands
            </Link>
          </p>
        )}

        {/* 2-column layout on desktop */}
        <div className="lg:grid lg:grid-cols-3 lg:gap-8">
          {/* Main content */}
          <div className="lg:col-span-2 space-y-8">
            {/* The answer — sourced, and available without any votes */}
            {(isPharma || equivalence.basis !== "UNVERIFIED") && (
              <EquivalenceSignal result={equivalence} />
            )}

            <ClinicalCaution caution={equivalence.caution} />

            {/* Brand hero */}
            <BrandHero
              nameBrandProductName={comparison.nameBrandProductName}
              nameBrand={comparison.nameBrand}
              nameBrandPrice={nameBrandPrice}
              verdict={live.verdict}
              totalVotes={live.totalVotes}
              savings={savings}
              categoryIcon={comparison.category?.icon ?? "\u{1F4E6}"}
              lastVerifiedAt={comparison.lastVerifiedAt ? comparison.lastVerifiedAt.toISOString() : null}
              flaggedOutdated={comparison.flaggedOutdated}
              slug={comparison.slug}
            />

            {/* Generic alternative */}
            <GenericAlternative
              genericProductName={comparison.genericProductName}
              genericBrand={comparison.genericBrand}
              genericStore={comparison.genericStore}
              genericPrice={genericPrice}
              categoryIcon={comparison.category?.icon ?? "\u{1F4E6}"}
            />

            {/* Evidence list */}
            <EvidenceList evidence={evidence} />

            {/* Evidence submission form */}
            <EvidenceForm comparisonId={comparison.id} />

            {isPharma && <MedicalDisclaimer />}
          </div>

          {/* Sidebar */}
          <aside className="mt-8 lg:mt-0 space-y-6">
            {/* Voting card */}
            <div className="glass rounded-2xl p-6 space-y-5 lg:sticky lg:top-20">
              <VoteButtons
                comparisonId={comparison.id}
                variant={isPharma ? "pharma" : "grocery"}
                initialVoteCounts={voteCounts}
              />
              <VoteBreakdown
                sameQuality={voteCounts.sameQuality}
                closeEnough={voteCounts.closeEnough}
                notWorthIt={voteCounts.notWorthIt}
                totalVotes={live.totalVotes}
              />
            </div>

            {/* Quick facts */}
            <QuickFacts evidence={evidence} />
          </aside>
        </div>
      </div>
    </div>
  );
}
