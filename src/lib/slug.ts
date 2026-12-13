import { prisma } from "@/lib/db";
import { slugify } from "./slugify";
import { brandedName } from "./seo";

export { slugify };

export async function generateUniqueSlug(
  genericName: string,
  nameBrandName: string
): Promise<string> {
  const base = slugify(`${genericName} vs ${nameBrandName}`);

  const existing = await prisma.productComparison.findFirst({
    where: { slug: base },
    select: { id: true },
  });

  if (!existing) {
    return base;
  }

  let counter = 2;
  while (true) {
    const candidate = `${base}-${counter}`;
    const collision = await prisma.productComparison.findFirst({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!collision) {
      return candidate;
    }
    counter++;
  }
}

/** Slug for a brand item hub, e.g. "general-mills-cheerios". */
export async function generateUniqueBrandItemSlug(brand: string, name: string): Promise<string> {
  const base = slugify(brandedName(brand, name)) || "item";

  let candidate = base;
  let counter = 2;
  while (
    await prisma.brandItem.findFirst({ where: { slug: candidate }, select: { id: true } })
  ) {
    candidate = `${base}-${counter}`;
    counter++;
  }
  return candidate;
}
