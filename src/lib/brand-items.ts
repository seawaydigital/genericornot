import { slugify } from "./slugify";

/**
 * Grouping existing brand<->generic pairs into BrandItem hubs.
 *
 * Pure: no database access, relative imports only, so the backfill script and
 * the seed can run it under tsx. The planner never merges fuzzy matches on its
 * own — it reports them so a human can fix the source rows first.
 */

export interface PairForPlanning {
  id: string;
  status: string;
  nameBrand: string;
  nameBrandProductName: string;
  categoryId: string;
  brandItemId: string | null;
  category: { slug: string } | null;
}

export interface PlannedBrandItem {
  key: string;
  slug: string;
  name: string;
  brand: string;
  categoryId: string;
  status: "APPROVED" | "PENDING";
  comparisonIds: string[];
}

export interface BrandItemPlan {
  items: PlannedBrandItem[];
  mixedCategories: Array<{ key: string; categoryIds: string[] }>;
  nearDuplicates: Array<[string, string]>;
}

export function normalizeKeyPart(text: string): string {
  return text
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * "Bumble Bee Chunk Light Tuna" with brand "Bumble Bee" -> "Chunk Light Tuna".
 * Only a whole-word prefix counts, so brand "Ad" leaves "Advil" alone.
 */
export function stripBrandPrefix(brand: string, productName: string): string {
  const b = brand.trim();
  const p = productName.trim();
  if (!b || !p.toLowerCase().startsWith(b.toLowerCase())) return p;

  const rest = p.slice(b.length);
  if (rest.length > 0 && !/^[\s(,\-–:]/.test(rest)) return p;

  const stripped = rest.replace(/^[\s,\-–:]+/, "").trim();
  return stripped.length > 0 ? stripped : p;
}

/** Identity of a brand item. Used by the backfill and by duplicate checks. */
export function brandItemKey(brand: string, productName: string): string {
  return `${normalizeKeyPart(brand)}|${normalizeKeyPart(stripBrandPrefix(brand, productName))}`;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

function withBrand(brand: string, name: string): string {
  return name.toLowerCase().startsWith(brand.toLowerCase()) ? name : `${brand} ${name}`;
}

export function planBrandItems(
  rows: ReadonlyArray<PairForPlanning>,
  options: { excludeCategorySlugs: readonly string[]; takenSlugs?: ReadonlySet<string> }
): BrandItemPlan {
  const excluded = new Set(options.excludeCategorySlugs);
  const eligible = rows
    .filter(
      (r) =>
        r.brandItemId === null &&
        r.status !== "REJECTED" &&
        !(r.category && excluded.has(r.category.slug))
    )
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));

  const groups = new Map<string, PairForPlanning[]>();
  for (const row of eligible) {
    const key = brandItemKey(row.nameBrand, row.nameBrandProductName);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const taken = new Set(options.takenSlugs ?? []);
  const items: PlannedBrandItem[] = [];
  const mixedCategories: BrandItemPlan["mixedCategories"] = [];
  const keys = [...groups.keys()].sort();

  for (const key of keys) {
    const group = groups.get(key)!;
    const first = group[0];
    const brand = first.nameBrand.trim();
    const name = stripBrandPrefix(brand, first.nameBrandProductName);

    // Insertion order is input order, so a tie keeps the first row's category.
    const categoryCounts = new Map<string, number>();
    for (const row of group) {
      categoryCounts.set(row.categoryId, (categoryCounts.get(row.categoryId) ?? 0) + 1);
    }
    let categoryId = first.categoryId;
    let best = 0;
    for (const [id, count] of categoryCounts) {
      if (count > best) {
        best = count;
        categoryId = id;
      }
    }
    if (categoryCounts.size > 1) {
      mixedCategories.push({ key, categoryIds: [...categoryCounts.keys()] });
    }

    const base = slugify(withBrand(brand, name)) || "item";
    let slug = base;
    let counter = 2;
    while (taken.has(slug)) {
      slug = `${base}-${counter}`;
      counter++;
    }
    taken.add(slug);

    items.push({
      key,
      slug,
      name,
      brand,
      categoryId,
      status: group.some((r) => r.status === "APPROVED") ? "APPROVED" : "PENDING",
      comparisonIds: group.map((r) => r.id),
    });
  }

  const nearDuplicates: Array<[string, string]> = [];
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (levenshtein(keys[i], keys[j]) <= 2) nearDuplicates.push([keys[i], keys[j]]);
    }
  }

  return { items, mixedCategories, nearDuplicates };
}
