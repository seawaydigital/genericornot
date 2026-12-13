import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";

const VALID_ACTIONS = ["approve", "reject"] as const;
type AdminAction = (typeof VALID_ACTIONS)[number];

export async function GET() {
  const result = await requireAdmin();
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const [comparisons, brandItems] = await Promise.all([
    prisma.productComparison.findMany({
      where: { status: "PENDING" },
      include: {
        submittedBy: true,
        category: true,
        brandItem: { select: { id: true, name: true, brand: true, status: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.brandItem.findMany({
      where: { status: "PENDING" },
      include: { submittedBy: { select: { name: true, username: true } }, category: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return NextResponse.json({ comparisons, brandItems: brandItems ?? [] });
}

async function reviewBrandItem(action: AdminAction, id: string, reason: unknown) {
  const existing = await prisma.brandItem.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Brand item not found" }, { status: 404 });
  }

  if (action === "approve") {
    const brandItem = await prisma.brandItem.update({
      where: { id },
      data: { status: "APPROVED" },
    });
    revalidatePath(`/item/${existing.slug}`);
    return NextResponse.json({ brandItem });
  }

  // A rejected item takes its pending store brands with it; they have
  // nowhere to be published.
  const brandItem = await prisma.brandItem.update({
    where: { id },
    data: { status: "REJECTED" },
  });
  await prisma.productComparison.updateMany({
    where: { brandItemId: id, status: "PENDING" },
    data: {
      status: "REJECTED",
      rejectionReason: typeof reason === "string" && reason ? reason : "Brand item rejected",
    },
  });
  return NextResponse.json({ brandItem });
}

export async function POST(req: NextRequest) {
  const result = await requireAdmin();
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  let data: Record<string, unknown>;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { action, comparisonId, brandItemId, reason } = data;

  if (!action || !VALID_ACTIONS.includes(action as AdminAction)) {
    return NextResponse.json(
      { error: `action must be one of: ${VALID_ACTIONS.join(", ")}` },
      { status: 400 }
    );
  }

  if (typeof brandItemId === "string" && brandItemId) {
    return reviewBrandItem(action as AdminAction, brandItemId, reason);
  }

  if (!comparisonId || typeof comparisonId !== "string") {
    return NextResponse.json(
      { error: "comparisonId or brandItemId is required" },
      { status: 400 }
    );
  }

  const existing = await prisma.productComparison.findUnique({
    where: { id: comparisonId },
  });

  if (!existing) {
    return NextResponse.json({ error: "Comparison not found" }, { status: 404 });
  }

  if (action === "approve") {
    const comparison = await prisma.productComparison.update({
      where: { id: comparisonId },
      data: { status: "APPROVED" },
    });

    await prisma.category.update({
      where: { id: existing.categoryId },
      data: { comparisonCount: { increment: 1 } },
    });

    // A store brand cannot be live on a hub that is not: approve both.
    if (existing.brandItemId) {
      const hub = await prisma.brandItem.findUnique({ where: { id: existing.brandItemId } });
      if (hub?.status === "PENDING") {
        await prisma.brandItem.update({ where: { id: hub.id }, data: { status: "APPROVED" } });
      }
      if (hub) revalidatePath(`/item/${hub.slug}`);
    }

    return NextResponse.json({ comparison });
  }

  // action === "reject"
  const comparison = await prisma.productComparison.update({
    where: { id: comparisonId },
    data: {
      status: "REJECTED",
      rejectionReason: typeof reason === "string" ? reason : null,
    },
  });

  return NextResponse.json({ comparison });
}
