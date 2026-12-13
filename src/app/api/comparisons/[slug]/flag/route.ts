import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/active-user";
import { flagLimiter } from "@/lib/rate-limit";

// Distinct people, not clicks: one OutdatedFlag row per person per comparison.
const FLAG_THRESHOLD = 3;

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireActiveUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const userId = auth.user.id;

  const rateLimit = flagLimiter.check(userId);
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Too many requests, please try again later" },
      { status: 429 }
    );
  }

  const { slug } = await params;

  const comparison = await prisma.productComparison.findUnique({
    where: { slug },
    select: { id: true, status: true, flaggedOutdated: true },
  });

  if (!comparison || comparison.status !== "APPROVED") {
    return NextResponse.json({ error: "Comparison not found" }, { status: 404 });
  }

  // A repeat from the same person is a no-op (ON CONFLICT DO NOTHING), which
  // is also safe against two of their requests racing each other.
  await prisma.outdatedFlag.createMany({
    data: [{ userId, comparisonId: comparison.id }],
    skipDuplicates: true,
  });

  const flagCount = await prisma.outdatedFlag.count({
    where: { comparisonId: comparison.id },
  });

  const updated = await prisma.productComparison.update({
    where: { id: comparison.id },
    data: {
      flagCount,
      flaggedOutdated: comparison.flaggedOutdated || flagCount >= FLAG_THRESHOLD,
    },
    select: { flagCount: true, flaggedOutdated: true },
  });

  return NextResponse.json({
    flagCount: updated.flagCount,
    flaggedOutdated: updated.flaggedOutdated,
  });
}
