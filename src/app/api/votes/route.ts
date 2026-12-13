import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { computeVerdict } from "@/lib/verdict";
import { voteLimiter } from "@/lib/rate-limit";
import { requireActiveUser } from "@/lib/active-user";

const VALID_VOTE_VALUES = ["SAME_QUALITY", "CLOSE_ENOUGH", "NOT_WORTH_IT"] as const;
type VoteValue = (typeof VALID_VOTE_VALUES)[number];

// A hub lists every store-brand alternative; this bounds one lookup.
const MAX_BATCH = 50;

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = req.nextUrl;

  // Hub pages are ISR-cached and know nothing about the reader, so they ask
  // for the reader's votes on every row in one request.
  const batch = searchParams.get("comparisonIds");
  if (batch !== null) {
    const ids = [...new Set(batch.split(",").map((id) => id.trim()).filter(Boolean))];
    if (ids.length === 0 || ids.length > MAX_BATCH) {
      return NextResponse.json(
        { error: `comparisonIds must list 1 to ${MAX_BATCH} ids` },
        { status: 400 }
      );
    }
    const rows = await prisma.vote.findMany({
      where: { userId: session.user.id, comparisonId: { in: ids } },
      select: { comparisonId: true, value: true },
    });
    return NextResponse.json({
      votes: Object.fromEntries(rows.map((r) => [r.comparisonId, r.value])),
    });
  }

  const comparisonId = searchParams.get("comparisonId");

  if (!comparisonId) {
    return NextResponse.json({ error: "comparisonId is required" }, { status: 400 });
  }

  const vote = await prisma.vote.findUnique({
    where: { userId_comparisonId: { userId: session.user.id, comparisonId } },
  });

  return NextResponse.json({ vote });
}

export async function POST(req: NextRequest) {
  const auth = await requireActiveUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const userId = auth.user.id;

  const rateLimit = voteLimiter.check(userId);
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Too many requests, please try again later" },
      { status: 429 }
    );
  }

  let data: Record<string, unknown>;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { comparisonId, value } = data;

  if (!comparisonId || typeof comparisonId !== "string") {
    return NextResponse.json({ error: "comparisonId is required" }, { status: 400 });
  }

  if (!value || typeof value !== "string") {
    return NextResponse.json({ error: "value is required" }, { status: 400 });
  }

  if (!VALID_VOTE_VALUES.includes(value as VoteValue)) {
    return NextResponse.json(
      { error: `value must be one of: ${VALID_VOTE_VALUES.join(", ")}` },
      { status: 400 }
    );
  }

  const comparison = await prisma.productComparison.findUnique({
    where: { id: comparisonId },
    include: { brandItem: { select: { slug: true } } },
  });

  if (!comparison || comparison.status !== "APPROVED") {
    return NextResponse.json({ error: "Comparison not found" }, { status: 404 });
  }

  const vote = await prisma.vote.upsert({
    where: { userId_comparisonId: { userId, comparisonId } },
    create: { userId, comparisonId, value: value as VoteValue },
    update: { value: value as VoteValue },
  });

  const voteCounts = await prisma.vote.groupBy({
    by: ["value"],
    where: { comparisonId },
    _count: true,
  });

  const counts = { sameQuality: 0, closeEnough: 0, notWorthIt: 0 };
  voteCounts.forEach((vc) => {
    if (vc.value === "SAME_QUALITY") counts.sameQuality = vc._count;
    else if (vc.value === "CLOSE_ENOUGH") counts.closeEnough = vc._count;
    else if (vc.value === "NOT_WORTH_IT") counts.notWorthIt = vc._count;
  });

  const result = computeVerdict(counts);

  await prisma.productComparison.update({
    where: { id: comparisonId },
    data: {
      verdict: result.verdict,
      confidenceScore: result.confidenceScore,
      totalVotes: result.totalVotes,
    },
  });

  // Both pages are ISR-cached; drop them so the new tally shows.
  revalidatePath(`/compare/${comparison.slug}`);
  if (comparison.brandItem?.slug) {
    revalidatePath(`/item/${comparison.brandItem.slug}`);
  }

  return NextResponse.json({
    vote,
    verdict: result.verdict,
    confidenceScore: result.confidenceScore,
    totalVotes: result.totalVotes,
  });
}
