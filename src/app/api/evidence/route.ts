import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/active-user";
import { evidenceLimiter } from "@/lib/rate-limit";
import { LIMITS, parseOptionalLink } from "@/lib/limits";

const VALID_EVIDENCE_TYPES = [
  "MANUFACTURER_INFO",
  "INGREDIENT_COMPARISON",
  "PHOTO",
  "VIDEO_LINK",
  "OTHER",
] as const;
type EvidenceType = (typeof VALID_EVIDENCE_TYPES)[number];

export async function POST(req: NextRequest) {
  const auth = await requireActiveUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const userId = auth.user.id;

  const rateLimit = evidenceLimiter.check(userId);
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

  const { comparisonId, type, title, content, url, imageUrl } = data;

  if (!comparisonId || typeof comparisonId !== "string") {
    return NextResponse.json({ error: "comparisonId is required" }, { status: 400 });
  }

  if (!type || typeof type !== "string") {
    return NextResponse.json({ error: "type is required" }, { status: 400 });
  }

  if (!VALID_EVIDENCE_TYPES.includes(type as EvidenceType)) {
    return NextResponse.json(
      { error: `type must be one of: ${VALID_EVIDENCE_TYPES.join(", ")}` },
      { status: 400 }
    );
  }

  const cleanTitle = typeof title === "string" ? title.trim() : "";
  if (!cleanTitle) {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }
  if (cleanTitle.length > LIMITS.evidenceTitle) {
    return NextResponse.json(
      { error: `title must be ${LIMITS.evidenceTitle} characters or fewer` },
      { status: 400 }
    );
  }

  const cleanContent = typeof content === "string" ? content.trim() : "";
  if (!cleanContent) {
    return NextResponse.json({ error: "content is required" }, { status: 400 });
  }
  if (cleanContent.length > LIMITS.evidenceContent) {
    return NextResponse.json(
      { error: `content must be ${LIMITS.evidenceContent} characters or fewer` },
      { status: 400 }
    );
  }

  // Rendered as "View source" links on a public page.
  const sourceLink = parseOptionalLink(url);
  const imageLink = parseOptionalLink(imageUrl);
  if (!sourceLink.ok || !imageLink.ok) {
    return NextResponse.json(
      { error: "Links must be full http:// or https:// addresses" },
      { status: 400 }
    );
  }

  const comparison = await prisma.productComparison.findUnique({
    where: { id: comparisonId },
  });

  if (!comparison) {
    return NextResponse.json({ error: "Comparison not found" }, { status: 404 });
  }

  const evidence = await prisma.evidence.create({
    data: {
      comparisonId,
      userId,
      type: type as EvidenceType,
      title: cleanTitle,
      content: cleanContent,
      url: sourceLink.value ?? undefined,
      imageUrl: imageLink.value ?? undefined,
    },
    include: {
      user: {
        select: {
          name: true,
          username: true,
          image: true,
        },
      },
    },
  });

  // The comparison page is ISR-cached; drop it so the contribution shows.
  revalidatePath(`/compare/${comparison.slug}`);

  return NextResponse.json({ evidence }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const comparisonId = searchParams.get("comparisonId");

  if (!comparisonId) {
    return NextResponse.json({ error: "comparisonId is required" }, { status: 400 });
  }

  const evidence = await prisma.evidence.findMany({
    where: { comparisonId },
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: {
          name: true,
          username: true,
          image: true,
        },
      },
    },
  });

  return NextResponse.json({ evidence });
}
