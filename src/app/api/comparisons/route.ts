import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Verdict } from "@prisma/client";
import { requireActiveUser } from "@/lib/active-user";
import { generateUniqueSlug } from "@/lib/slug";
import { submissionLimiter } from "@/lib/rate-limit";
import { LIMITS, parseOptionalLink } from "@/lib/limits";
import { revalidatePath } from "next/cache";
import { brandedName } from "@/lib/seo";

const VALID_SORTS = ["totalVotes", "createdAt", "confidenceScore"] as const;
type SortField = (typeof VALID_SORTS)[number];

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;

  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10) || 20)
  );
  const categoryId = searchParams.get("categoryId") ?? undefined;
  const verdictParam = searchParams.get("verdict");
  const sortParam = searchParams.get("sort") ?? "totalVotes";

  const sort: SortField = VALID_SORTS.includes(sortParam as SortField)
    ? (sortParam as SortField)
    : "totalVotes";

  const verdict =
    verdictParam && Object.values(Verdict).includes(verdictParam as Verdict)
      ? (verdictParam as Verdict)
      : undefined;

  const where = {
    status: "APPROVED" as const,
    ...(categoryId ? { categoryId } : {}),
    ...(verdict ? { verdict } : {}),
  };

  const [comparisons, total] = await Promise.all([
    prisma.productComparison.findMany({
      where,
      include: { category: true },
      orderBy: { [sort]: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.productComparison.count({ where }),
  ]);

  return NextResponse.json({
    comparisons,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
}

const GENERIC_FIELDS = ["genericProductName", "genericBrand", "genericStore"] as const;
const NAME_BRAND_FIELDS = ["nameBrandProductName", "nameBrand", "categoryId"] as const;
type TextField = (typeof GENERIC_FIELDS)[number] | (typeof NAME_BRAND_FIELDS)[number];

const MAX_LENGTH: Partial<Record<TextField, number>> = {
  genericProductName: LIMITS.productName,
  nameBrandProductName: LIMITS.productName,
  genericBrand: LIMITS.brandName,
  nameBrand: LIMITS.brandName,
  genericStore: LIMITS.storeName,
};

const PRICE_FIELDS = ["genericPrice", "nameBrandPrice"] as const;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export async function POST(req: NextRequest) {
  const auth = await requireActiveUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const userId = auth.user.id;
  // The fast path trusts the database role, not the session token.
  const isAdmin = auth.user.role === "ADMIN";

  const rateLimit = submissionLimiter.check(userId);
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

  const brandItemId = text(data.brandItemId) || null;

  // With a brand item, the name-brand side comes from it, not the client.
  const required: readonly TextField[] = brandItemId
    ? GENERIC_FIELDS
    : [...GENERIC_FIELDS, ...NAME_BRAND_FIELDS];
  const errors: Record<string, string> = {};
  for (const field of required) {
    const value = text(data[field]);
    if (!value) {
      errors[field] = `${field} is required`;
      continue;
    }
    const max = MAX_LENGTH[field];
    if (max !== undefined && value.length > max) {
      errors[field] = `${field} must be ${max} characters or fewer`;
    }
  }

  for (const field of PRICE_FIELDS) {
    const price = data[field];
    if (typeof price === "number" && !(price >= 0 && price <= LIMITS.maxPrice)) {
      errors[field] = `${field} must be between 0 and ${LIMITS.maxPrice}`;
    }
  }

  const genericImage = parseOptionalLink(data.genericImageUrl);
  const nameBrandImage = parseOptionalLink(data.nameBrandImageUrl);
  if (!genericImage.ok) errors.genericImageUrl = "genericImageUrl must be an http(s) link";
  if (!nameBrandImage.ok) errors.nameBrandImageUrl = "nameBrandImageUrl must be an http(s) link";

  // The note is published as evidence, so it gets evidence's bound.
  const note = text(data.note);
  if (note.length > LIMITS.evidenceContent) {
    errors.note = `note must be ${LIMITS.evidenceContent} characters or fewer`;
  }

  if (Object.keys(errors).length > 0 || !genericImage.ok || !nameBrandImage.ok) {
    return NextResponse.json({ errors }, { status: 400 });
  }

  let nameBrand = text(data.nameBrand);
  let nameBrandProductName = text(data.nameBrandProductName);
  let categoryId = text(data.categoryId);
  let hub: { id: string; slug: string; status: string } | null = null;

  if (brandItemId) {
    const brandItem = await prisma.brandItem.findUnique({ where: { id: brandItemId } });
    const visible =
      brandItem !== null &&
      brandItem.status !== "REJECTED" &&
      (brandItem.status === "APPROVED" || isAdmin || brandItem.submittedById === userId);
    if (!brandItem || !visible) {
      return NextResponse.json({ error: "Brand item not found" }, { status: 404 });
    }
    hub = brandItem;
    nameBrand = brandItem.brand;
    nameBrandProductName = brandedName(brandItem.brand, brandItem.name);
    categoryId = brandItem.categoryId;
  }

  const genericProductName = text(data.genericProductName);
  const slug = await generateUniqueSlug(genericProductName, nameBrandProductName);

  const comparison = await prisma.productComparison.create({
    data: {
      slug,
      genericProductName,
      genericBrand: text(data.genericBrand),
      genericStore: text(data.genericStore),
      genericPrice: typeof data.genericPrice === "number" ? data.genericPrice : null,
      genericImageUrl: genericImage.value,
      nameBrandProductName,
      nameBrand,
      nameBrandPrice: typeof data.nameBrandPrice === "number" ? data.nameBrandPrice : null,
      nameBrandImageUrl: nameBrandImage.value,
      categoryId,
      brandItemId: hub?.id ?? null,
      // The admin's own additions go live straight away.
      status: isAdmin ? "APPROVED" : "PENDING",
      verdict: "PENDING",
      confidenceScore: 0,
      totalVotes: 0,
      submittedById: userId,
    },
  });

  if (note) {
    await prisma.evidence.create({
      data: {
        comparisonId: comparison.id,
        userId,
        type: "OTHER",
        title: "Submitter's note",
        content: note,
        confidence: "COMMUNITY",
      },
    });
  }

  if (isAdmin && hub) {
    if (hub.status === "PENDING") {
      await prisma.brandItem.update({ where: { id: hub.id }, data: { status: "APPROVED" } });
    }
    revalidatePath(`/item/${hub.slug}`);
  }

  return NextResponse.json({ comparison }, { status: 201 });
}
