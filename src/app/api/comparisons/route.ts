import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Verdict } from "@prisma/client";
import { requireActiveUser } from "@/lib/active-user";
import { generateUniqueSlug } from "@/lib/slug";
import { submissionLimiter } from "@/lib/rate-limit";
import { LIMITS, parseOptionalLink } from "@/lib/limits";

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

const REQUIRED_FIELDS = [
  "genericProductName",
  "genericBrand",
  "genericStore",
  "nameBrandProductName",
  "nameBrand",
  "categoryId",
] as const;

const MAX_LENGTH: Partial<Record<(typeof REQUIRED_FIELDS)[number], number>> = {
  genericProductName: LIMITS.productName,
  nameBrandProductName: LIMITS.productName,
  genericBrand: LIMITS.brandName,
  nameBrand: LIMITS.brandName,
  genericStore: LIMITS.storeName,
};

const PRICE_FIELDS = ["genericPrice", "nameBrandPrice"] as const;

export async function POST(req: NextRequest) {
  const auth = await requireActiveUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const userId = auth.user.id;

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

  const errors: Record<string, string> = {};
  for (const field of REQUIRED_FIELDS) {
    if (!data[field] || typeof data[field] !== "string" || !(data[field] as string).trim()) {
      errors[field] = `${field} is required`;
      continue;
    }
    const max = MAX_LENGTH[field];
    if (max !== undefined && (data[field] as string).trim().length > max) {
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

  if (Object.keys(errors).length > 0 || !genericImage.ok || !nameBrandImage.ok) {
    return NextResponse.json({ errors }, { status: 400 });
  }

  const slug = await generateUniqueSlug(
    data.genericProductName as string,
    data.nameBrandProductName as string
  );

  const comparison = await prisma.productComparison.create({
    data: {
      slug,
      genericProductName: (data.genericProductName as string).trim(),
      genericBrand: (data.genericBrand as string).trim(),
      genericStore: (data.genericStore as string).trim(),
      genericPrice: typeof data.genericPrice === "number" ? data.genericPrice : null,
      genericImageUrl: genericImage.value,
      nameBrandProductName: (data.nameBrandProductName as string).trim(),
      nameBrand: (data.nameBrand as string).trim(),
      nameBrandPrice: typeof data.nameBrandPrice === "number" ? data.nameBrandPrice : null,
      nameBrandImageUrl: nameBrandImage.value,
      categoryId: (data.categoryId as string).trim(),
      status: "PENDING",
      verdict: "PENDING",
      confidenceScore: 0,
      totalVotes: 0,
      submittedById: userId,
    },
  });

  return NextResponse.json({ comparison }, { status: 201 });
}
