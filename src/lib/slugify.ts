/**
 * URL slug from free text.
 *
 * Kept free of imports so scripts and the seed, which run under tsx without
 * the app's database client, can use it.
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .substring(0, 80)
    .replace(/^-|-$/g, "");
}
