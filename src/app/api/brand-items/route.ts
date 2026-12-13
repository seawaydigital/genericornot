import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { submissionLimiter } from "@/lib/rate-limit";
import { generateUniqueBrandItemSlug } from "@/lib/slug";
import { brandItemKey, stripBrandPrefix } from "@/lib/brand-items";
import { PHARMA_CATEGORY_SLUGS } from "@/lib/integrity";
import { requireActiveUser } from "@/lib/active-user";
import { LIMITS } from "@/lib/limits";

// A size is a short label ("18 oz", "12 x 355 mL"); the brand bound is ample.
const FIELD_LIMITS = { name: LIMITS.productName, brand: LIMITS.brandName, size: LIMITS.brandName } as const;

const SELECT = {
  id: true,
  slug: true,
  name: true,
  brand: true,
  size: true,
  categoryId: true,
  status: true,
} as const;

/** Approved items, plus the reader's own items still awaiting review. */
function visibleTo(userId: string | undefined) {
  return userId
    ? {
        OR: [
          { status: "APPROVED" as const },
          { status: "PENDING" as const, submittedById: userId },
        ],
      }
    : { status: "APPROVED" as const };
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const { searchParams } = req.nextUrl;

  const slug = searchParams.get("slug");
  if (slug) {
    const brandItem = await prisma.brandItem.findFirst({
      where: { slug, ...visibleTo(userId) },
      select: SELECT,
    });
    if (!brandItem) {
      return NextResponse.json({ error: "Brand item not found" }, { status: 404 });
    }
    return NextResponse.json({ brandItem });
  }

  const q = (searchParams.get("q") ?? "").trim().slice(0, LIMITS.searchQuery);
  if (q.length < 2) {
    return NextResponse.json({ brandItems: [] });
  }

  const brandItems = await prisma.brandItem.findMany({
    where: {
      AND: [
        visibleTo(userId),
        {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { brand: { contains: q, mode: "insensitive" } },
          ],
        },
      ],
    },
    select: SELECT,
    orderBy: { name: "asc" },
    take: 10,
  });

  return NextResponse.json({ brandItems });
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

export async function POST(req: NextRequest) {
  const auth = await requireActiveUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const user = auth.user;

  const rateLimit = submissionLimiter.check(user.id);
  if (!rateLimit.success) {
    return NextResponse.json({ error: "Too many requests, please try again later" }, { status: 429 });
  }

  let data: Record<string, unknown>;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const name = text(data.name);
  const brand = text(data.brand);
  const categoryId = text(data.categoryId);
  const size = text(data.size) || null;

  const errors: Record<string, string> = {};
  if (!name) errors.name = "Product name is required";
  if (!brand) errors.brand = "Brand is required";
  if (!categoryId) errors.categoryId = "Category is required";
  for (const [field, value] of Object.entries({ name, brand, size: size ?? "" })) {
    const max = FIELD_LIMITS[field as keyof typeof FIELD_LIMITS];
    if (value.length > max) errors[field] = `Keep this to ${max} characters or fewer`;
  }
  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ errors }, { status: 400 });
  }

  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { slug: true },
  });
  if (!category) {
    return NextResponse.json({ errors: { categoryId: "Unknown category" } }, { status: 400 });
  }
  if ((PHARMA_CATEGORY_SLUGS as readonly string[]).includes(category.slug)) {
    return NextResponse.json(
      { errors: { categoryId: "Medicines come from FDA data, not from brand items" } },
      { status: 400 }
    );
  }

  // Same normalised key as the backfill, so "Cheerios" and "General Mills
  // Cheerios" by General Mills are recognised as one item.
  const cleanName = stripBrandPrefix(brand, name);
  const key = brandItemKey(brand, cleanName);
  const sameBrand = await prisma.brandItem.findMany({
    where: { brand: { equals: brand, mode: "insensitive" }, status: { not: "REJECTED" } },
    select: SELECT,
  });
  const duplicate = sameBrand.find((b) => brandItemKey(b.brand, b.name) === key);
  if (duplicate) {
    return NextResponse.json({ brandItem: duplicate, duplicate: true });
  }

  // The admin's own additions go live straight away — the fast path for
  // tracking new items. Everyone else's wait in the approval queue. The role
  // comes from the database, not the session token.
  const isAdmin = user.role === "ADMIN";
  const create = async () =>
    prisma.brandItem.create({
      data: {
        slug: await generateUniqueBrandItemSlug(brand, cleanName),
        name: cleanName,
        brand,
        size,
        categoryId,
        status: isAdmin ? "APPROVED" : "PENDING",
        submittedById: user.id,
      },
      select: SELECT,
    });

  let brandItem;
  try {
    brandItem = await create();
  } catch (err) {
    // Another submission claimed the same free slug between the check and the
    // insert. Look again once; a second collision is a real failure.
    if (!isUniqueViolation(err)) throw err;
    brandItem = await create();
  }

  return NextResponse.json({ brandItem }, { status: 201 });
}
