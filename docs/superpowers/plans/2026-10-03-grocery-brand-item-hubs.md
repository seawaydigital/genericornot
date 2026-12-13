# Grocery-First Launch: Brand Item Hubs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make genericornot.com grocery-first: one hub page per name-brand grocery item listing every store-brand alternative, one-tap "Worth it / Close enough / Stick with brand" voting that survives sign-in, and a fast way for the admin to add items — while pharma pages keep their FDA-sourced answers.

**Architecture:** Add a `BrandItem` table; existing `ProductComparison` rows gain a nullable `brandItemId` and become the hub's "alternatives", so votes, evidence, search and admin approval keep working. New pure modules (`brand-items.ts`, `hub.ts`, `vote-labels.ts`, `pending-vote.ts`, `safe-callback.ts`) hold all logic and are unit-tested; pages stay thin. Hub pages are ISR-cached and never read the session on the server.

**Tech Stack:** Next.js 16 App Router, Prisma v7 + Neon adapter, NextAuth v4, Tailwind v4, Vitest + React Testing Library + happy-dom.

**Spec:** `docs/superpowers/specs/2026-10-03-grocery-brand-item-hubs-design.md`

**Spec refinements made while planning (intentional):**
- Brand item grouping key uses the product name *with the brand prefix stripped*, so "Bumble Bee Chunk Light Tuna" and "Chunk Light Tuna" (brand Bumble Bee) group together.
- Homepage grocery suggestions are coffee, ketchup, tuna, yogurt, flour, spaghetti — chosen because the seed actually has those items (cereal/peanut butter/paper towels do not resolve).
- Category counts keep counting approved comparisons (each store version is a comparison), rather than hubs + standalone.
- Grocery pair pages hide the "We haven't verified this one yet" banner; it still shows on pharma pages and whenever a grocery row has a sourced basis.
- Top Rated shows most-rated store brands (live votes) above verified generics.
- The submit form does not prefill the name-brand price from earlier alternatives (deferred; prices vary by store).

**Ground rules for every task:**
- Work in the worktree root. Run commands from there.
- Tests live in `__tests__/` next to the source. Use fixtures from `src/test/fixtures.ts` and `prismaMock` from `src/test/mock-prisma.ts`.
- Never run any script against a database in Phases 1–2. `.env` may point at **production**. Database scripts run only in Phase 3, with the owner's confirmation.
- Commit after each task with the message given. End every commit message with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Pre-launch hardening landed after this plan was written (branch `claude/pre-launch-checklist-112cb7`). Several tasks below (11, 15, 23, 24, 26) show whole-file code written before it; when executing them, keep these and do not delete their tests:**
- **Every write route authenticates with `requireActiveUser()`** (`src/lib/active-user.ts`), never `getServerSession()` alone. It reads the account from the database, so suspensions (`User.bannedAt`) and deleted accounts take effect immediately instead of when the 30-day token expires. Read-only routes (vote lookups, `visibleTo`) may keep `getServerSession()`. `requireAdmin()` is database-backed too, and returns `{ user }`, not `{ session }`.
- **Text and link fields are bounded** by `LIMITS` / `parseOptionalLink()` in `src/lib/limits.ts`: product names 200, brand/store 100, evidence title 200 / content 5,000, prices 0–10,000, links http(s) only and ≤ 2,048. Task 23's brand-item fields and Task 24's evidence note need the same treatment; forms mirror the limits with `maxLength`.
- **JSON-LD is written with `serializeJsonLd()`** (`src/lib/seo.ts`), never `JSON.stringify` — a submitted name containing `</script>` otherwise runs as markup. Task 15's snippet is already updated.
- **Outdated flags are one row per person** (`OutdatedFlag`, unique on `userId + comparisonId`); `flagCount` is rewritten from that count.
- Regression tests that must survive: the "rejects a suspended account" cases in the votes, evidence, comparisons and flag route tests; the input-limit suites in the evidence and comparisons tests; `ComparisonPage structured data` in the compare page test.

---

## File map

| File | Status | Responsibility |
|---|---|---|
| `prisma/schema.prisma` | modify | `BrandItem` model, `ProductComparison.brandItemId` |
| `prisma/apply-brand-item-migration.ts` | create | Additive prod migration (table, column, FKs, indexes) |
| `prisma/seed.ts` | modify | Build hubs for seeded grocery pairs |
| `scripts/build-brand-items.ts` | create | Backfill CLI (dry-run default) |
| `scripts/fix-integrity.ts` | modify | Stop unpublishing grocery |
| `src/lib/slugify.ts` | create | Pure `slugify` |
| `src/lib/slug.ts` | modify | Re-export `slugify`; `generateUniqueBrandItemSlug` |
| `src/lib/brand-items.ts` | create | Pure grouping planner + key normalisation |
| `src/lib/integrity.ts` | modify | Remove unpublish plan |
| `src/lib/verdict.ts` | modify | Export types; `describeCommunityRead` |
| `src/lib/vote-labels.ts` | create | Vote wording per variant; `formatCommunityRead` |
| `src/lib/hub.ts` | create | Pure hub shaping: alternative views, ranking, card summary, search collapse |
| `src/lib/hub-queries.ts` | create | DB loaders for hubs and hub cards |
| `src/lib/safe-callback.ts` | create | Open-redirect-safe `callbackUrl` |
| `src/lib/pending-vote.ts` | create | Hold a signed-out vote across sign-in |
| `src/lib/navigate.ts` | create | `navigateTo()` (mockable full-page navigation) |
| `src/lib/seo.ts` | modify | `getHubMetadata`, `getHubJsonLd` |
| `src/lib/search.ts` | modify | Return brand item fields for collapsing |
| `src/app/api/votes/route.ts` | modify | Batch GET, no account-age block, revalidate hub |
| `src/app/api/brand-items/route.ts` | create | Search/fetch and create brand items |
| `src/app/api/comparisons/route.ts` | modify | `brandItemId`, admin auto-approve, note → evidence |
| `src/app/api/admin/route.ts` | modify | Approve/reject brand items |
| `src/app/item/[slug]/page.tsx` | create | Hub page |
| `src/app/compare/[slug]/page.tsx` | modify | Hub link, grocery wording, indexing rule |
| `src/app/page.tsx` | modify | Grocery-first homepage |
| `src/app/categories/[slug]/page.tsx` | modify | Hubs + standalone comparisons |
| `src/app/top-rated/page.tsx` | modify | Most-rated store brands + verified |
| `src/app/search/page.tsx` | modify | Collapse results into hub cards |
| `src/app/sitemap.ts` | modify | Hubs; voted pairs |
| `src/app/auth/signin/page.tsx`, `signin-form.tsx` | modify | Honour `callbackUrl` |
| `src/app/submit/page.tsx` | rewrite | Server wrapper reading `?brandItem=` |
| `src/app/submit/submit-form.tsx` | create | Two-step client form |
| `src/app/admin/page.tsx` | modify | Load pending brand items |
| `src/components/comparison/VoteButtons.tsx` | rewrite | Variants, signed-out tap, resume, batch-fed mode |
| `src/components/hub/AlternativeRow.tsx` | create | One alternative on a hub |
| `src/components/hub/HubAlternatives.tsx` | create | Client list; loads the reader's votes in one call |
| `src/components/hub/BrandItemCard.tsx` | create | Hub card for listings |
| `src/components/home/TrendingSection.tsx` | modify | `title` / `viewAllHref` props |
| `src/components/admin/SubmissionQueue.tsx` | rewrite | Brand items + alternatives |
| `src/components/layout/Navbar.tsx` | modify | "Add an item", "Pharmacy" |
| `src/lib/popular-searches.ts` | create | Homepage suggestions |
| `src/test/fixtures.ts` | modify | `brandItemId`, `makeBrandItem` |
| `CLAUDE.md` | modify | Document the grocery-first architecture |

---

# Phase 1 — Foundations

### Task 0: Install and baseline

**Files:** none

- [ ] **Step 1: Install dependencies** (also runs `prisma generate` via `postinstall`)

Run: `npm install`
Expected: completes without errors.

- [ ] **Step 2: Baseline the suite**

Run: `npm test`
Expected: `Tests  505 passed` (approximately; record the exact number — later tasks compare against it).

Run: `npx tsc --noEmit` → no output. Run: `npx eslint src --max-warnings=0` → no output.

No commit.

---

### Task 1: Schema — `BrandItem` and `brandItemId`

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `src/test/fixtures.ts`

- [ ] **Step 1: Add the `BrandItem` model**

In `prisma/schema.prisma`, add directly after the `Category` model:

```prisma
/// A name-brand product a shopper recognises ("General Mills Cheerios").
/// Its store-brand alternatives are ProductComparison rows pointing here.
/// Pharma comparisons never belong to a BrandItem.
model BrandItem {
  id            String           @id @default(uuid())
  slug          String           @unique
  name          String
  brand         String
  size          String?
  categoryId    String
  status        ComparisonStatus @default(PENDING)
  submittedById String?
  createdAt     DateTime         @default(now())
  updatedAt     DateTime         @updatedAt

  category     Category            @relation(fields: [categoryId], references: [id])
  submittedBy  User?               @relation("BrandItemSubmittedBy", fields: [submittedById], references: [id])
  alternatives ProductComparison[]

  @@index([categoryId])
  @@index([status])
}
```

- [ ] **Step 2: Add back-relations**

In `model User`, after the line `comparisons ProductComparison[] @relation("SubmittedBy")`, add:

```prisma
  brandItems  BrandItem[]         @relation("BrandItemSubmittedBy")
```

In `model Category`, after `comparisons ProductComparison[]`, add:

```prisma
  brandItems  BrandItem[]
```

- [ ] **Step 3: Add `brandItemId` to `ProductComparison`**

In `model ProductComparison`, directly after the line `allergenNotes        String?`, add:

```prisma

  // Grocery and household rows belong to a BrandItem hub; pharma rows do not.
  brandItemId          String?
```

In the relations block of the same model (after `evidence    Evidence[]`), add:

```prisma
  brandItem   BrandItem? @relation(fields: [brandItemId], references: [id])
```

In the index block (after `@@index([activeIngredient])`), add:

```prisma
  @@index([brandItemId])
```

- [ ] **Step 4: Regenerate the client**

Run: `npx prisma generate`
Expected: `Generated Prisma Client`.

- [ ] **Step 5: See the fixture break**

Run: `npx tsc --noEmit`
Expected: an error in `src/test/fixtures.ts` — property `brandItemId` is missing.

- [ ] **Step 6: Update fixtures**

In `src/test/fixtures.ts`, change the import line to:

```ts
import type { BrandItem, Category, ProductComparison, User } from "@prisma/client";
```

In `makeComparison`'s `row` literal, after `allergenNotes: null,` add:

```ts
    brandItemId: null,
```

Append to the file:

```ts
export function makeBrandItem(overrides: Partial<BrandItem> = {}): BrandItem {
  return {
    id: "bi-1",
    slug: "general-mills-cheerios",
    name: "Cheerios",
    brand: "General Mills",
    size: null,
    categoryId: "cat-1",
    status: "APPROVED",
    submittedById: null,
    createdAt: new Date("2026-04-01"),
    updatedAt: new Date("2026-04-01"),
    ...overrides,
  };
}
```

- [ ] **Step 7: Verify**

Run: `npx tsc --noEmit` → no output. Run: `npm test` → same count as Task 0, all passing.

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma src/test/fixtures.ts
git commit -m "feat(schema): add BrandItem hubs and ProductComparison.brandItemId"
```

---

### Task 2: Pure `slugify` and brand item slugs

**Files:**
- Create: `src/lib/slugify.ts`
- Modify: `src/lib/slug.ts`
- Test: `src/lib/__tests__/brand-item-slug.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/__tests__/brand-item-slug.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { generateUniqueBrandItemSlug, slugify } from "../slug";
import { slugify as pureSlugify } from "../slugify";

describe("generateUniqueBrandItemSlug", () => {
  beforeEach(() => vi.clearAllMocks());

  it("prefixes the brand when the name does not already carry it", async () => {
    prismaMock.brandItem.findFirst.mockResolvedValue(null);
    await expect(generateUniqueBrandItemSlug("General Mills", "Cheerios")).resolves.toBe(
      "general-mills-cheerios"
    );
  });

  it("does not repeat a brand already in the name", async () => {
    prismaMock.brandItem.findFirst.mockResolvedValue(null);
    await expect(generateUniqueBrandItemSlug("Heinz", "Heinz Tomato Ketchup")).resolves.toBe(
      "heinz-tomato-ketchup"
    );
  });

  it("adds a counter on collision", async () => {
    prismaMock.brandItem.findFirst
      .mockResolvedValueOnce({ id: "taken" } as never)
      .mockResolvedValueOnce(null);
    await expect(generateUniqueBrandItemSlug("Heinz", "Ketchup")).resolves.toBe("heinz-ketchup-2");
  });
});

describe("slugify", () => {
  it("is the same function from both modules", () => {
    expect(slugify).toBe(pureSlugify);
    expect(slugify("A & B")).toBe("a-b");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/__tests__/brand-item-slug.test.ts`
Expected: FAIL — cannot resolve `../slugify` / `generateUniqueBrandItemSlug` is not exported.

- [ ] **Step 3: Create `src/lib/slugify.ts`**

```ts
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
```

- [ ] **Step 4: Rewrite `src/lib/slug.ts`**

```ts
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
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/__tests__/brand-item-slug.test.ts src/lib/__tests__/slug.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/slugify.ts src/lib/slug.ts src/lib/__tests__/brand-item-slug.test.ts
git commit -m "feat(slug): pure slugify module and brand item slug generation"
```

---

### Task 3: Additive production migration script

**Files:**
- Create: `prisma/apply-brand-item-migration.ts`

This script is **not run** in this task. It runs in Phase 3 with owner confirmation. Its SQL mirrors what `prisma db push` would create, so the later push sees no diff for these objects.

- [ ] **Step 1: Create the script**

```ts
/**
 * Add the BrandItem table and ProductComparison.brandItemId without dropping
 * anything, so the previously deployed code keeps working until the new code
 * is live. Mirrors the objects `prisma db push` would create for the schema,
 * so a later push finds nothing to change here.
 *
 * Usage:
 *   npx tsx prisma/apply-brand-item-migration.ts
 *
 * Idempotent — every statement is guarded. Asks for confirmation first.
 */

import "dotenv/config";
import * as readline from "node:readline";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const steps: Array<{ name: string; sql: string }> = [
  {
    name: "Create BrandItem table",
    sql: `CREATE TABLE IF NOT EXISTS "BrandItem" (
      "id" TEXT NOT NULL,
      "slug" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "brand" TEXT NOT NULL,
      "size" TEXT,
      "categoryId" TEXT NOT NULL,
      "status" "ComparisonStatus" NOT NULL DEFAULT 'PENDING',
      "submittedById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "BrandItem_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: "Unique BrandItem.slug",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS "BrandItem_slug_key" ON "BrandItem"("slug")`,
  },
  {
    name: "Index BrandItem.categoryId",
    sql: `CREATE INDEX IF NOT EXISTS "BrandItem_categoryId_idx" ON "BrandItem"("categoryId")`,
  },
  {
    name: "Index BrandItem.status",
    sql: `CREATE INDEX IF NOT EXISTS "BrandItem_status_idx" ON "BrandItem"("status")`,
  },
  {
    name: "FK BrandItem.categoryId -> Category",
    sql: `DO $$ BEGIN
      ALTER TABLE "BrandItem" ADD CONSTRAINT "BrandItem_categoryId_fkey"
        FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
  {
    name: "FK BrandItem.submittedById -> User",
    sql: `DO $$ BEGIN
      ALTER TABLE "BrandItem" ADD CONSTRAINT "BrandItem_submittedById_fkey"
        FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
  {
    name: "Add ProductComparison.brandItemId",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "brandItemId" TEXT`,
  },
  {
    name: "Index ProductComparison.brandItemId",
    sql: `CREATE INDEX IF NOT EXISTS "ProductComparison_brandItemId_idx" ON "ProductComparison"("brandItemId")`,
  },
  {
    name: "FK ProductComparison.brandItemId -> BrandItem",
    sql: `DO $$ BEGIN
      ALTER TABLE "ProductComparison" ADD CONSTRAINT "ProductComparison_brandItemId_fkey"
        FOREIGN KEY ("brandItemId") REFERENCES "BrandItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
];

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const host = new URL(url).host;
  console.log(`Brand item migration target: ${host}\n`);

  const answer = await prompt(`Apply ${steps.length} additive steps to ${host}? [y/N] `);
  if (answer.trim().toLowerCase() !== "y") {
    console.log("Aborted.");
    return;
  }

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  let failed = 0;
  for (const step of steps) {
    process.stdout.write(`${step.name}... `);
    try {
      await prisma.$executeRawUnsafe(step.sql);
      console.log("✓");
    } catch (err) {
      failed++;
      const e = err as { meta?: { message?: string }; message?: string };
      console.log(`✗  ${e?.meta?.message ?? e?.message ?? err}`);
    }
  }
  await prisma.$disconnect();

  if (failed) {
    console.log(`\nFinished with ${failed} error(s) — see above.`);
    process.exit(1);
  }
  console.log("\nDone. Next: deploy, then run scripts/build-brand-items.ts.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no output. (Do **not** execute the script.)

- [ ] **Step 3: Commit**

```bash
git add prisma/apply-brand-item-migration.ts
git commit -m "chore(db): additive brand item migration script for production"
```

---

### Task 4: Brand item grouping planner

**Files:**
- Create: `src/lib/brand-items.ts`
- Test: `src/lib/__tests__/brand-items.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/brand-items.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  brandItemKey,
  levenshtein,
  normalizeKeyPart,
  planBrandItems,
  stripBrandPrefix,
  type PairForPlanning,
} from "../brand-items";

function pair(overrides: Partial<PairForPlanning> = {}): PairForPlanning {
  return {
    id: "c1",
    status: "APPROVED",
    nameBrand: "Bumble Bee",
    nameBrandProductName: "Bumble Bee Chunk Light Tuna",
    categoryId: "grocery-id",
    brandItemId: null,
    category: { slug: "grocery" },
    ...overrides,
  };
}

const opts = { excludeCategorySlugs: ["health-otc"] };

describe("normalizeKeyPart", () => {
  it("lowercases, drops trademark marks, and collapses punctuation", () => {
    expect(normalizeKeyPart("  Chips Ahoy!® Original  ")).toBe("chips ahoy original");
    expect(normalizeKeyPart("Mac & Cheese")).toBe("mac and cheese");
  });
});

describe("stripBrandPrefix", () => {
  it("removes a whole-word brand prefix", () => {
    expect(stripBrandPrefix("Bumble Bee", "Bumble Bee Chunk Light Tuna")).toBe("Chunk Light Tuna");
  });

  it("leaves the name alone when the brand is not a whole-word prefix", () => {
    expect(stripBrandPrefix("Ad", "Advil Ibuprofen")).toBe("Advil Ibuprofen");
  });

  it("keeps the name when it is only the brand", () => {
    expect(stripBrandPrefix("Coca-Cola", "Coca-Cola")).toBe("Coca-Cola");
  });

  it("leaves names without the brand alone", () => {
    expect(stripBrandPrefix("Post", "Honey Bunches of Oats")).toBe("Honey Bunches of Oats");
  });
});

describe("brandItemKey", () => {
  it("matches the same item with or without the brand in the product name", () => {
    expect(brandItemKey("Bumble Bee", "Bumble Bee Chunk Light Tuna")).toBe(
      brandItemKey("bumble bee", "Chunk Light Tuna")
    );
  });
});

describe("levenshtein", () => {
  it("counts single-character edits", () => {
    expect(levenshtein("ketchup", "ketchups")).toBe(1);
    expect(levenshtein("abc", "abc")).toBe(0);
    expect(levenshtein("", "abc")).toBe(3);
  });
});

describe("planBrandItems", () => {
  it("groups pairs for the same brand item into one hub", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1" }),
        pair({ id: "c2", nameBrandProductName: "Chunk Light Tuna" }),
      ],
      opts
    );
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({
      slug: "bumble-bee-chunk-light-tuna",
      name: "Chunk Light Tuna",
      brand: "Bumble Bee",
      categoryId: "grocery-id",
      status: "APPROVED",
      comparisonIds: ["c1", "c2"],
    });
  });

  it("excludes pharma categories", () => {
    const plan = planBrandItems([pair({ category: { slug: "health-otc" } })], opts);
    expect(plan.items).toEqual([]);
  });

  it("skips rows already attached to a hub and rejected rows", () => {
    const plan = planBrandItems(
      [pair({ id: "c1", brandItemId: "bi-1" }), pair({ id: "c2", status: "REJECTED" })],
      opts
    );
    expect(plan.items).toEqual([]);
  });

  it("is PENDING when no pair in the group is approved", () => {
    const plan = planBrandItems([pair({ status: "PENDING" })], opts);
    expect(plan.items[0].status).toBe("PENDING");
  });

  it("uses the most common category and reports groups that span categories", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1", categoryId: "a" }),
        pair({ id: "c2", categoryId: "b" }),
        pair({ id: "c3", categoryId: "b" }),
      ],
      opts
    );
    expect(plan.items[0].categoryId).toBe("b");
    expect(plan.mixedCategories).toEqual([
      { key: plan.items[0].key, categoryIds: ["a", "b"] },
    ]);
  });

  it("avoids slugs that are already taken", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1", nameBrand: "Heinz", nameBrandProductName: "Ketchup" }),
        pair({ id: "c2", nameBrand: "Heinz", nameBrandProductName: "Ketchup!" }),
      ],
      { ...opts, takenSlugs: new Set(["heinz-ketchup"]) }
    );
    // "Ketchup" and "Ketchup!" normalise to the same key, so this is one hub.
    expect(plan.items.map((i) => i.slug)).toEqual(["heinz-ketchup-2"]);
  });

  it("reports near-duplicate keys instead of merging them", () => {
    const plan = planBrandItems(
      [
        pair({ id: "c1", nameBrand: "Ocean Spray", nameBrandProductName: "Cranberry Juice" }),
        pair({ id: "c2", nameBrand: "OceanSpray", nameBrandProductName: "Cranberry Juice" }),
      ],
      opts
    );
    expect(plan.items).toHaveLength(2);
    expect(plan.nearDuplicates).toEqual([
      ["ocean spray|cranberry juice", "oceanspray|cranberry juice"],
    ]);
  });

  it("is deterministic regardless of input order", () => {
    const rows = [
      pair({ id: "c2", nameBrand: "Heinz", nameBrandProductName: "Ketchup" }),
      pair({ id: "c1" }),
    ];
    expect(planBrandItems(rows, opts)).toEqual(planBrandItems([...rows].reverse(), opts));
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/__tests__/brand-items.test.ts`
Expected: FAIL — cannot resolve `../brand-items`.

- [ ] **Step 3: Implement `src/lib/brand-items.ts`**

```ts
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
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/__tests__/brand-items.test.ts`
Expected: PASS (all).

- [ ] **Step 5: Commit**

```bash
git add src/lib/brand-items.ts src/lib/__tests__/brand-items.test.ts
git commit -m "feat(brand-items): pure planner grouping pairs into brand item hubs"
```

---

### Task 5: Backfill CLI `scripts/build-brand-items.ts`

**Files:**
- Create: `scripts/build-brand-items.ts`

Not executed in this task.

- [ ] **Step 1: Create the script**

```ts
/**
 * Group existing grocery and household comparisons into BrandItem hubs.
 *
 * Usage:
 *   npx tsx scripts/build-brand-items.ts            # dry run — prints the plan
 *   npx tsx scripts/build-brand-items.ts --apply    # writes, after confirmation
 *
 * Reads DATABASE_URL from .env. Idempotent: rows that already belong to a hub
 * are skipped. Review the "near duplicates" and "mixed categories" sections of
 * the dry run and fix the source rows before applying.
 */

import "dotenv/config";
import * as readline from "node:readline";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { planBrandItems } from "../src/lib/brand-items";
import { PHARMA_CATEGORY_SLUGS } from "../src/lib/integrity";

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
}

async function main() {
  const apply = process.argv.includes("--apply");
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set. Add it to .env.");
    process.exit(1);
  }
  const host = new URL(dbUrl).host;
  console.log(`Target database host: ${host}`);
  console.log(`Mode:                 ${apply ? "APPLY (writes)" : "dry run"}\n`);

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: dbUrl }) });

  try {
    const [rows, existing] = await Promise.all([
      prisma.productComparison.findMany({
        where: { brandItemId: null },
        select: {
          id: true,
          status: true,
          nameBrand: true,
          nameBrandProductName: true,
          categoryId: true,
          brandItemId: true,
          category: { select: { slug: true } },
        },
      }),
      prisma.brandItem.findMany({ select: { slug: true } }),
    ]);

    const plan = planBrandItems(rows, {
      excludeCategorySlugs: PHARMA_CATEGORY_SLUGS,
      takenSlugs: new Set(existing.map((e) => e.slug)),
    });

    const attached = plan.items.reduce((n, i) => n + i.comparisonIds.length, 0);
    console.log(`Unattached comparisons loaded: ${rows.length}`);
    console.log(`Brand items to create:         ${plan.items.length}`);
    console.log(`Comparisons to attach:         ${attached}\n`);

    for (const item of plan.items) {
      console.log(
        `  /item/${item.slug}  ${item.brand} — ${item.name}  (${item.status}, ${item.comparisonIds.length} alt)`
      );
    }

    if (plan.mixedCategories.length) {
      console.log("\nGroups spanning more than one category (most common category wins):");
      for (const m of plan.mixedCategories) console.log(`  ${m.key}: ${m.categoryIds.join(", ")}`);
    }
    if (plan.nearDuplicates.length) {
      console.log("\nNear-duplicate keys (NOT merged — fix the source rows if these are the same item):");
      for (const [a, b] of plan.nearDuplicates) console.log(`  "${a}"  ~  "${b}"`);
    }

    if (!apply) {
      console.log("\nDry run — nothing written. Re-run with --apply to commit these changes.");
      return;
    }

    const answer = await prompt(`\nCreate ${plan.items.length} brand items on ${host}? [y/N] `);
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Aborted.");
      return;
    }

    let created = 0;
    for (const item of plan.items) {
      const id = randomUUID();
      await prisma.$transaction([
        prisma.brandItem.create({
          data: {
            id,
            slug: item.slug,
            name: item.name,
            brand: item.brand,
            categoryId: item.categoryId,
            status: item.status,
          },
        }),
        prisma.productComparison.updateMany({
          where: { id: { in: item.comparisonIds }, brandItemId: null },
          data: { brandItemId: id },
        }),
      ]);
      created++;
    }
    console.log(`\nCreated ${created} brand items. Done.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no output.

- [ ] **Step 3: Commit**

```bash
git add scripts/build-brand-items.ts
git commit -m "chore(scripts): brand item backfill CLI with dry run and ambiguity report"
```

---

### Task 6: Integrity fix no longer unpublishes grocery

**Files:**
- Modify: `src/lib/integrity.ts`
- Modify: `src/lib/__tests__/integrity.test.ts`
- Modify: `scripts/fix-integrity.ts`

- [ ] **Step 1: Replace the unpublish tests**

In `src/lib/__tests__/integrity.test.ts`, delete these four tests: `"unpublishes approved comparisons outside the pharma categories"`, `"keeps pharma comparisons published"`, `"does not re-unpublish comparisons that are not currently approved"`, `"treats a missing category as non-pharma"`. In their place add:

```ts
  // Grocery is now the main experience. Its answer is the community's, so a
  // missing sourced basis is no reason to hide it.
  it("never plans to unpublish anything", () => {
    const plan = planIntegrityFix([
      comparison({ id: "g-1", category: { slug: "grocery" } }),
      comparison({ id: "rx-1", category: { slug: "health-otc" } }),
      comparison({ id: "x-1", category: null }),
    ]);
    expect(plan).not.toHaveProperty("unpublishIds");
  });
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/__tests__/integrity.test.ts`
Expected: FAIL — `plan` still has `unpublishIds`.

- [ ] **Step 3: Update `src/lib/integrity.ts`**

Replace the `PHARMA_CATEGORY_SLUGS` doc comment with:

```ts
/**
 * Categories served by the FDA-backed pharma flow. Comparisons here never
 * belong to a BrandItem hub; everything else is grocery/household.
 */
```

In `interface IntegrityPlan`, delete the line `unpublishIds: string[];`.

In the `planIntegrityFix` doc comment, delete the two lines describing `unpublishIds`.

In the function body delete: `const unpublishIds: string[] = [];`, `const pharmaSlugs = new Set<string>(PHARMA_CATEGORY_SLUGS);`, the `isPharma` constant and the `if (comparison.status === "APPROVED" && !isPharma) { ... }` block. Change the return to:

```ts
  return { counterResets, evidenceDowngrades };
```

- [ ] **Step 4: Update `scripts/fix-integrity.ts`**

- In the header comment, delete item `2. Unpublish approved comparisons outside the pharma categories...` (both lines) and renumber item 3 to 2. Delete the sentence starting "Unpublishing sets status to PENDING".
- Change the import from `@prisma/client` to `import { PrismaClient, EvidenceConfidence, Verdict } from "@prisma/client";`
- Change `import { planIntegrityFix, PHARMA_CATEGORY_SLUGS } from "../src/lib/integrity";` to `import { planIntegrityFix } from "../src/lib/integrity";`
- Delete the line ``console.log(`Pharma categories:    ${PHARMA_CATEGORY_SLUGS.join(", ")}`);``
- Delete the line ``console.log(`Comparisons to unpublish: ${plan.unpublishIds.length}`);``
- Delete the `const unpublished = await prisma.productComparison.updateMany({...});` statement.
- Delete the line ``console.log(`Unpublished:          ${unpublished.count}`);``

- [ ] **Step 5: Verify**

Run: `npx vitest run src/lib/__tests__/integrity.test.ts` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/integrity.ts src/lib/__tests__/integrity.test.ts scripts/fix-integrity.ts
git commit -m "fix(integrity): keep grocery published; still reset fabricated counters"
```

---

### Task 7: Community read and vote wording

**Files:**
- Modify: `src/lib/verdict.ts`
- Create: `src/lib/vote-labels.ts`
- Test: `src/lib/__tests__/verdict.test.ts` (append), `src/lib/__tests__/vote-labels.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/__tests__/verdict.test.ts` (merge `describeCommunityRead` into the existing import from `"../verdict"`):

```ts
describe("describeCommunityRead", () => {
  const counts = (sameQuality: number, closeEnough: number, notWorthIt: number) => ({
    sameQuality,
    closeEnough,
    notWorthIt,
  });

  it("says nothing when there are no votes", () => {
    expect(describeCommunityRead(counts(0, 0, 0))).toEqual({ kind: "none", total: 0 });
  });

  it("gives an early read below five votes", () => {
    expect(describeCommunityRead(counts(3, 1, 0))).toEqual({
      kind: "early",
      total: 4,
      top: "SAME_QUALITY",
      topCount: 3,
    });
  });

  it("reports a split early read on a tie", () => {
    expect(describeCommunityRead(counts(1, 1, 0))).toMatchObject({ kind: "early", top: null });
  });

  it("hands over to the verdict at five votes", () => {
    expect(describeCommunityRead(counts(4, 1, 0))).toEqual({
      kind: "verdict",
      total: 5,
      verdict: "SAME_QUALITY",
    });
  });
});
```

Create `src/lib/__tests__/vote-labels.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { formatCommunityRead, VOTE_LABELS } from "../vote-labels";

describe("VOTE_LABELS", () => {
  it("uses shopper wording for grocery", () => {
    expect(VOTE_LABELS.grocery).toEqual({
      SAME_QUALITY: "Worth it",
      CLOSE_ENOUGH: "Close enough",
      NOT_WORTH_IT: "Stick with brand",
    });
  });

  it("keeps experience wording for pharma", () => {
    expect(VOTE_LABELS.pharma.SAME_QUALITY).toBe("Worked the same");
  });
});

describe("formatCommunityRead", () => {
  it("invites the first rating", () => {
    expect(formatCommunityRead({ kind: "none", total: 0 })).toBe("No ratings yet — be the first");
  });

  it("formats an early read", () => {
    expect(
      formatCommunityRead({ kind: "early", total: 4, top: "SAME_QUALITY", topCount: 3 })
    ).toBe("Early read: 3 of 4 say worth it");
  });

  it("formats a split", () => {
    expect(formatCommunityRead({ kind: "early", total: 2, top: null, topCount: 1 })).toBe(
      "Early read: split (2 ratings)"
    );
  });

  it("formats a verdict", () => {
    expect(formatCommunityRead({ kind: "verdict", total: 12, verdict: "NOT_WORTH_IT" })).toBe(
      "Stick with brand · 12 ratings"
    );
    expect(formatCommunityRead({ kind: "verdict", total: 6, verdict: "MIXED" })).toBe(
      "Mixed reviews · 6 ratings"
    );
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/lib/__tests__/verdict.test.ts src/lib/__tests__/vote-labels.test.ts`
Expected: FAIL — `describeCommunityRead` not exported; `../vote-labels` missing.

- [ ] **Step 3: Update `src/lib/verdict.ts`**

Change the first lines from `interface VoteCounts {` to `export interface VoteCounts {`, `type VoteValue =` to `export type VoteValue =`, and `interface VerdictResult {` to `export interface VerdictResult {`.

Append:

```ts
/**
 * What the community has said so far, in a form the UI can phrase honestly.
 *
 * Below five votes there is no verdict, but there is still something true to
 * report ("2 of 3 say worth it"). Every number here comes from real Vote rows.
 */
export type CommunityRead =
  | { kind: "none"; total: 0 }
  | { kind: "early"; total: number; top: VoteValue | null; topCount: number }
  | { kind: "verdict"; total: number; verdict: VerdictResult["verdict"] };

export function describeCommunityRead(counts: VoteCounts): CommunityRead {
  const total = counts.sameQuality + counts.closeEnough + counts.notWorthIt;
  if (total === 0) return { kind: "none", total: 0 };

  if (total < 5) {
    const entries: Array<[VoteValue, number]> = [
      ["SAME_QUALITY", counts.sameQuality],
      ["CLOSE_ENOUGH", counts.closeEnough],
      ["NOT_WORTH_IT", counts.notWorthIt],
    ];
    const topCount = Math.max(...entries.map(([, n]) => n));
    const leaders = entries.filter(([, n]) => n === topCount);
    return { kind: "early", total, topCount, top: leaders.length === 1 ? leaders[0][0] : null };
  }

  return { kind: "verdict", total, verdict: computeVerdict(counts).verdict };
}
```

- [ ] **Step 4: Create `src/lib/vote-labels.ts`**

```ts
import type { CommunityRead, VerdictResult, VoteValue } from "./verdict";

/**
 * Grocery asks a shopper's question ("is it worth it?"); pharma asks about
 * experience, because whether a drug is equivalent is answered by FDA data.
 * Stored VoteValues are the same for both.
 */
export type VoteVariant = "grocery" | "pharma";

export const VOTE_LABELS: Record<VoteVariant, Record<VoteValue, string>> = {
  grocery: {
    SAME_QUALITY: "Worth it",
    CLOSE_ENOUGH: "Close enough",
    NOT_WORTH_IT: "Stick with brand",
  },
  pharma: {
    SAME_QUALITY: "Worked the same",
    CLOSE_ENOUGH: "Close enough",
    NOT_WORTH_IT: "Noticed a difference",
  },
};

export const VERDICT_LABELS: Record<VerdictResult["verdict"], string> = {
  SAME_QUALITY: "Worth it",
  CLOSE_ENOUGH: "Close enough",
  NOT_WORTH_IT: "Stick with brand",
  MIXED: "Mixed reviews",
  PENDING: "Not enough ratings",
};

const plural = (n: number) => `${n} rating${n === 1 ? "" : "s"}`;

export function formatCommunityRead(read: CommunityRead, variant: VoteVariant = "grocery"): string {
  if (read.kind === "none") return "No ratings yet — be the first";
  if (read.kind === "early") {
    if (read.top === null) return `Early read: split (${plural(read.total)})`;
    const label = VOTE_LABELS[variant][read.top].toLowerCase();
    return `Early read: ${read.topCount} of ${read.total} say ${label}`;
  }
  return `${VERDICT_LABELS[read.verdict]} · ${plural(read.total)}`;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/__tests__/verdict.test.ts src/lib/__tests__/vote-labels.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/verdict.ts src/lib/vote-labels.ts src/lib/__tests__/verdict.test.ts src/lib/__tests__/vote-labels.test.ts
git commit -m "feat(votes): honest early reads and grocery vote wording"
```

---

### Task 8: Pure hub shaping (`src/lib/hub.ts`)

**Files:**
- Create: `src/lib/hub.ts`
- Test: `src/lib/__tests__/hub.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/hub.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  collapseToHubs,
  rankAlternatives,
  summarizeHub,
  toAlternativeView,
  type AlternativeRowInput,
} from "../hub";

function alt(overrides: Partial<AlternativeRowInput> = {}): AlternativeRowInput {
  return {
    id: "a1",
    slug: "great-value-tuna-vs-bumble-bee",
    genericProductName: "Great Value Chunk Light Tuna",
    genericBrand: "Great Value",
    genericStore: "Walmart",
    genericPrice: 1,
    nameBrand: "Bumble Bee",
    nameBrandPrice: 2,
    equivalenceBasis: "UNVERIFIED",
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    votes: [],
    ...overrides,
  };
}

const votes = (...values: Array<"SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT">) =>
  values.map((value) => ({ value }));

describe("toAlternativeView", () => {
  it("converts prices, computes savings, and tallies real votes", () => {
    const view = toAlternativeView(alt({ votes: votes("SAME_QUALITY", "CLOSE_ENOUGH") }));
    expect(view).toMatchObject({
      id: "a1",
      productName: "Great Value Chunk Light Tuna",
      brand: "Great Value",
      store: "Walmart",
      price: 1,
      savings: 50,
      counts: { sameQuality: 1, closeEnough: 1, notWorthIt: 0 },
      read: { kind: "early", top: null },
      fact: null,
    });
  });

  it("accepts Decimal-like prices", () => {
    const view = toAlternativeView(alt({ genericPrice: { toString: () => "2.50" } }));
    expect(view.price).toBe(2.5);
  });

  it("surfaces a sourced fact when one is asserted", () => {
    const view = toAlternativeView(
      alt({
        equivalenceBasis: "SAME_MANUFACTURER",
        equivalenceSource: "Made by Bumble Bee Foods",
        equivalenceSourceUrl: "https://example.com/source",
      })
    );
    expect(view.fact).not.toBeNull();
    expect(view.fact?.sourceUrl).toBe("https://example.com/source");
  });
});

describe("rankAlternatives", () => {
  it("orders by verdict strength, then votes, then savings", () => {
    const ranked = rankAlternatives(
      [
        alt({ id: "pending-cheap", genericPrice: 0.5 }),
        alt({ id: "pending-dear", genericPrice: 1.5 }),
        alt({
          id: "worth-it",
          votes: votes("SAME_QUALITY", "SAME_QUALITY", "SAME_QUALITY", "SAME_QUALITY", "NOT_WORTH_IT"),
        }),
        alt({
          id: "stick",
          votes: votes("NOT_WORTH_IT", "NOT_WORTH_IT", "NOT_WORTH_IT", "NOT_WORTH_IT", "SAME_QUALITY"),
        }),
      ].map(toAlternativeView)
    );
    expect(ranked.map((a) => a.id)).toEqual(["worth-it", "stick", "pending-cheap", "pending-dear"]);
  });

  it("does not mutate its input", () => {
    const input = [alt({ id: "b", genericPrice: 1.5 }), alt({ id: "a", genericPrice: 0.5 })].map(
      toAlternativeView
    );
    rankAlternatives(input);
    expect(input.map((a) => a.id)).toEqual(["b", "a"]);
  });
});

describe("summarizeHub", () => {
  it("summarises alternatives for a card", () => {
    const card = summarizeHub({
      slug: "bumble-bee-chunk-light-tuna",
      name: "Chunk Light Tuna",
      brand: "Bumble Bee",
      category: { icon: "🛒" },
      alternatives: [
        alt({ id: "a1", genericPrice: 1, votes: votes("SAME_QUALITY") }),
        alt({ id: "a2", genericBrand: "Kirkland", genericPrice: 1.5 }),
      ],
    });
    expect(card).toMatchObject({
      slug: "bumble-bee-chunk-light-tuna",
      categoryIcon: "🛒",
      alternativeCount: 2,
      bestSavings: 50,
      totalVotes: 1,
      topAlternative: { brand: "Great Value", read: { kind: "early", top: "SAME_QUALITY" } },
    });
  });

  it("has no top alternative when there are none", () => {
    const card = summarizeHub({ slug: "x", name: "X", brand: "Y", category: null, alternatives: [] });
    expect(card.topAlternative).toBeNull();
    expect(card.bestSavings).toBeNull();
    expect(card.categoryIcon).toBe("📦");
  });
});

describe("collapseToHubs", () => {
  const row = (id: string, hub: string | null, price = 1) => ({
    id,
    slug: `pair-${id}`,
    genericPrice: price,
    nameBrandPrice: 2,
    category: { icon: "🛒" },
    brandItemSlug: hub,
    brandItemName: hub ? "Chunk Light Tuna" : null,
    brandItemBrand: hub ? "Bumble Bee" : null,
  });

  it("collapses rows of the same hub into one hub entry at the first position", () => {
    const collapsed = collapseToHubs([row("1", "tuna"), row("2", null), row("3", "tuna", 0.5)]);
    expect(collapsed.map((c) => c.kind)).toEqual(["hub", "pair"]);
    expect(collapsed[0]).toMatchObject({
      kind: "hub",
      slug: "tuna",
      name: "Chunk Light Tuna",
      brand: "Bumble Bee",
      alternativeCount: 2,
      bestSavings: 75,
    });
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/__tests__/hub.test.ts`
Expected: FAIL — cannot resolve `../hub`.

- [ ] **Step 3: Implement `src/lib/hub.ts`**

```ts
import {
  computeSavings,
  computeVerdict,
  describeCommunityRead,
  tallyVotes,
  type CommunityRead,
  type VoteCounts,
  type VoteValue,
} from "./verdict";
import { resolveEquivalence, type EquivalenceBasis } from "./equivalence";

/**
 * Shaping BrandItem hubs for display. Pure — the pages fetch rows and pass
 * them in. Every number shown comes from real Vote rows via tallyVotes().
 */

/** Prisma Decimal, a plain number, or null. */
type Numeric = number | { toString(): string } | null;
const toNumber = (value: Numeric): number | null => (value == null ? null : Number(value));

export interface AlternativeRowInput {
  id: string;
  slug: string;
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  genericPrice: Numeric;
  nameBrand: string;
  nameBrandPrice: Numeric;
  equivalenceBasis: EquivalenceBasis;
  equivalenceSource: string | null;
  equivalenceSourceUrl: string | null;
  votes: ReadonlyArray<{ value: VoteValue }>;
}

export interface AlternativeView {
  id: string;
  slug: string;
  productName: string;
  brand: string;
  store: string;
  price: number | null;
  nameBrandPrice: number | null;
  savings: number | null;
  counts: VoteCounts;
  read: CommunityRead;
  fact: { headline: string; detail: string | null; sourceUrl: string | null } | null;
}

export function toAlternativeView(row: AlternativeRowInput): AlternativeView {
  const price = toNumber(row.genericPrice);
  const nameBrandPrice = toNumber(row.nameBrandPrice);
  const counts = tallyVotes(row.votes);

  // Grocery alternatives have no FDA rows; this reads the hand-asserted basis.
  const equivalence = resolveEquivalence(
    {
      nameBrand: row.nameBrand,
      activeIngredient: null,
      strength: null,
      dosageForm: null,
      isPrescription: null,
      equivalenceBasis: row.equivalenceBasis,
      equivalenceSource: row.equivalenceSource,
      equivalenceSourceUrl: row.equivalenceSourceUrl,
      clinicalCaution: null,
    },
    []
  );

  return {
    id: row.id,
    slug: row.slug,
    productName: row.genericProductName,
    brand: row.genericBrand,
    store: row.genericStore,
    price,
    nameBrandPrice,
    savings: computeSavings(price, nameBrandPrice),
    counts,
    read: describeCommunityRead(counts),
    fact:
      equivalence.basis === "UNVERIFIED"
        ? null
        : { headline: equivalence.headline, detail: equivalence.detail, sourceUrl: equivalence.sourceUrl },
  };
}

const VERDICT_RANK: Record<string, number> = {
  SAME_QUALITY: 0,
  CLOSE_ENOUGH: 1,
  MIXED: 2,
  NOT_WORTH_IT: 3,
  PENDING: 4,
};

const totalOf = (c: VoteCounts) => c.sameQuality + c.closeEnough + c.notWorthIt;

/** Best-rated first, then most-rated, then biggest savings. Returns a copy. */
export function rankAlternatives<T extends Pick<AlternativeView, "counts" | "savings">>(
  alternatives: ReadonlyArray<T>
): T[] {
  return [...alternatives].sort((a, b) => {
    const byVerdict =
      VERDICT_RANK[computeVerdict(a.counts).verdict] - VERDICT_RANK[computeVerdict(b.counts).verdict];
    if (byVerdict !== 0) return byVerdict;
    const byVotes = totalOf(b.counts) - totalOf(a.counts);
    if (byVotes !== 0) return byVotes;
    return (b.savings ?? -Infinity) - (a.savings ?? -Infinity);
  });
}

export interface HubRowInput {
  slug: string;
  name: string;
  brand: string;
  category: { icon: string } | null;
  alternatives: ReadonlyArray<AlternativeRowInput>;
}

export interface HubCardData {
  slug: string;
  name: string;
  brand: string;
  categoryIcon: string;
  alternativeCount: number;
  bestSavings: number | null;
  totalVotes: number;
  topAlternative: { brand: string; read: CommunityRead } | null;
}

const maxOrNull = (values: Array<number | null>): number | null => {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? Math.max(...present) : null;
};

export function summarizeHub(hub: HubRowInput): HubCardData {
  const ranked = rankAlternatives(hub.alternatives.map(toAlternativeView));
  const top = ranked[0];
  return {
    slug: hub.slug,
    name: hub.name,
    brand: hub.brand,
    categoryIcon: hub.category?.icon ?? "\u{1F4E6}",
    alternativeCount: ranked.length,
    bestSavings: maxOrNull(ranked.map((a) => a.savings)),
    totalVotes: ranked.reduce((n, a) => n + totalOf(a.counts), 0),
    topAlternative: top ? { brand: top.brand, read: top.read } : null,
  };
}

export interface SearchRowForCollapse {
  id: string;
  slug: string;
  genericPrice: number | null;
  nameBrandPrice: number | null;
  category?: { icon: string } | null;
  brandItemSlug?: string | null;
  brandItemName?: string | null;
  brandItemBrand?: string | null;
}

export type CollapsedResult<T> =
  | { kind: "pair"; row: T }
  | {
      kind: "hub";
      slug: string;
      name: string;
      brand: string;
      categoryIcon: string;
      alternativeCount: number;
      bestSavings: number | null;
    };

/**
 * Search ranks individual pairs; a shopper wants one card per brand item.
 * The hub takes the position of its best-ranked match.
 */
export function collapseToHubs<T extends SearchRowForCollapse>(rows: ReadonlyArray<T>): CollapsedResult<T>[] {
  const out: CollapsedResult<T>[] = [];
  const hubIndex = new Map<string, number>();

  for (const row of rows) {
    const savings = computeSavings(row.genericPrice, row.nameBrandPrice);
    if (!row.brandItemSlug) {
      out.push({ kind: "pair", row });
      continue;
    }
    const existing = hubIndex.get(row.brandItemSlug);
    if (existing === undefined) {
      hubIndex.set(row.brandItemSlug, out.length);
      out.push({
        kind: "hub",
        slug: row.brandItemSlug,
        name: row.brandItemName ?? "",
        brand: row.brandItemBrand ?? "",
        categoryIcon: row.category?.icon ?? "\u{1F4E6}",
        alternativeCount: 1,
        bestSavings: savings,
      });
      continue;
    }
    const hub = out[existing];
    if (hub.kind === "hub") {
      hub.alternativeCount++;
      hub.bestSavings = maxOrNull([hub.bestSavings, savings]);
    }
  }
  return out;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/__tests__/hub.test.ts`
Expected: PASS. If the `SAME_MANUFACTURER` test fails, read `resolveEquivalence` in `src/lib/equivalence.ts` (the branch at `if (comparison.equivalenceBasis !== "UNVERIFIED")`) and check the input matches what it expects. Do not change `equivalence.ts`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/hub.ts src/lib/__tests__/hub.test.ts
git commit -m "feat(hub): pure alternative views, ranking, card summaries, search collapse"
```

---

### Task 9: Safe sign-in return path

**Files:**
- Create: `src/lib/safe-callback.ts`
- Modify: `src/app/auth/signin/page.tsx`, `src/app/auth/signin/signin-form.tsx`
- Test: `src/lib/__tests__/safe-callback.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import { safeCallbackUrl } from "../safe-callback";

describe("safeCallbackUrl", () => {
  it("keeps a same-site path, including query and hash", () => {
    expect(safeCallbackUrl("/item/cheerios?x=1#vote-a1")).toBe("/item/cheerios?x=1#vote-a1");
  });

  it.each([
    [undefined],
    [null],
    [""],
    ["https://evil.example/"],
    ["//evil.example/"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["item/cheerios"],
    ["/item\n/cheerios"],
  ])("falls back to / for %j", (input) => {
    expect(safeCallbackUrl(input as string | null | undefined)).toBe("/");
  });

  it("takes the first value of a repeated parameter", () => {
    expect(safeCallbackUrl(["/a", "/b"])).toBe("/a");
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/__tests__/safe-callback.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement `src/lib/safe-callback.ts`**

```ts
/**
 * Where to send someone after sign-in.
 *
 * Only a path on this site is accepted. Anything else — another origin, a
 * protocol-relative "//host", a backslash trick, control characters — falls
 * back to the homepage, so the sign-in page cannot be used as an open redirect.
 */
export function safeCallbackUrl(raw: string | string[] | null | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || value.length === 0) return "/";
  if (!value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  // A char-code loop rather than a regex: eslint's no-control-regex rejects
  // control characters in a pattern.
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return "/";
  }
  return value;
}
```

- [ ] **Step 4: Wire it into the sign-in page**

Replace `src/app/auth/signin/page.tsx` with:

```tsx
import { authOptions } from "@/lib/auth";
import { safeCallbackUrl } from "@/lib/safe-callback";
import { SignInForm } from "./signin-form";

interface PageProps {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}

export default async function SignInPage({ searchParams }: PageProps) {
  const { callbackUrl } = await searchParams;
  const availableProviders = (authOptions.providers ?? []).map((p) => p.id);
  return (
    <SignInForm availableProviders={availableProviders} callbackUrl={safeCallbackUrl(callbackUrl)} />
  );
}
```

In `src/app/auth/signin/signin-form.tsx`:
- In `type Props`, add after `availableProviders: string[];`:

```ts
  /** Already sanitised by the server page. */
  callbackUrl?: string;
```

- Change the signature to `export function SignInForm({ availableProviders, callbackUrl = "/" }: Props) {`
- Change both `{ callbackUrl: "/" }` occurrences to `{ callbackUrl }`.

- [ ] **Step 5: Verify**

Run: `npx vitest run src/lib/__tests__/safe-callback.test.ts` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/safe-callback.ts src/lib/__tests__/safe-callback.test.ts src/app/auth/signin/page.tsx src/app/auth/signin/signin-form.tsx
git commit -m "fix(auth): return to the originating page after sign-in, same-site only"
```

---

### Task 10: Holding a vote across sign-in

**Files:**
- Create: `src/lib/pending-vote.ts`, `src/lib/navigate.ts`
- Test: `src/lib/__tests__/pending-vote.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import {
  PENDING_VOTE_KEY,
  PENDING_VOTE_TTL_MS,
  savePendingVote,
  takePendingVote,
} from "../pending-vote";

describe("pending vote", () => {
  beforeEach(() => window.sessionStorage.clear());
  const storage = () => window.sessionStorage;

  it("round-trips a vote for the same comparison and clears it", () => {
    savePendingVote(storage(), { comparisonId: "a1", value: "SAME_QUALITY" }, 1000);
    expect(takePendingVote(storage(), "a1", 2000)).toBe("SAME_QUALITY");
    expect(storage().getItem(PENDING_VOTE_KEY)).toBeNull();
  });

  it("leaves a vote meant for another comparison in place", () => {
    savePendingVote(storage(), { comparisonId: "a1", value: "SAME_QUALITY" }, 1000);
    expect(takePendingVote(storage(), "a2", 2000)).toBeNull();
    expect(storage().getItem(PENDING_VOTE_KEY)).not.toBeNull();
  });

  it("discards an expired vote", () => {
    savePendingVote(storage(), { comparisonId: "a1", value: "CLOSE_ENOUGH" }, 0);
    expect(takePendingVote(storage(), "a1", PENDING_VOTE_TTL_MS + 1)).toBeNull();
    expect(storage().getItem(PENDING_VOTE_KEY)).toBeNull();
  });

  it("discards garbage", () => {
    storage().setItem(PENDING_VOTE_KEY, "{not json");
    expect(takePendingVote(storage(), "a1")).toBeNull();
    expect(storage().getItem(PENDING_VOTE_KEY)).toBeNull();
  });

  it("rejects an unknown vote value", () => {
    storage().setItem(
      PENDING_VOTE_KEY,
      JSON.stringify({ comparisonId: "a1", value: "DROP TABLE", at: Date.now() })
    );
    expect(takePendingVote(storage(), "a1")).toBeNull();
  });

  it("is a no-op without storage", () => {
    expect(savePendingVote(null, { comparisonId: "a1", value: "SAME_QUALITY" })).toBe(false);
    expect(takePendingVote(null, "a1")).toBeNull();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/__tests__/pending-vote.test.ts` → FAIL.

- [ ] **Step 3: Implement `src/lib/pending-vote.ts`**

```ts
import type { VoteValue } from "./verdict";

/**
 * A signed-out tap on a vote button is held here while the reader signs in,
 * then cast when they land back on the page. sessionStorage is per tab and
 * cleared when the tab closes, which is the lifetime we want.
 */
export const PENDING_VOTE_KEY = "gon:pendingVote";
export const PENDING_VOTE_TTL_MS = 30 * 60 * 1000;

const VALUES: ReadonlyArray<VoteValue> = ["SAME_QUALITY", "CLOSE_ENOUGH", "NOT_WORTH_IT"];

export function getSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Private mode or blocked storage: fall back to a plain sign-in redirect.
    return null;
  }
}

export function savePendingVote(
  storage: Storage | null,
  vote: { comparisonId: string; value: VoteValue },
  now = Date.now()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PENDING_VOTE_KEY, JSON.stringify({ ...vote, at: now }));
    return true;
  } catch {
    return false;
  }
}

/** Returns and clears the held vote if it belongs to this comparison. */
export function takePendingVote(
  storage: Storage | null,
  comparisonId: string,
  now = Date.now()
): VoteValue | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(PENDING_VOTE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: { comparisonId?: unknown; value?: unknown; at?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    storage.removeItem(PENDING_VOTE_KEY);
    return null;
  }

  const valid =
    typeof parsed.comparisonId === "string" &&
    typeof parsed.at === "number" &&
    VALUES.includes(parsed.value as VoteValue);
  if (!valid || now - (parsed.at as number) > PENDING_VOTE_TTL_MS) {
    storage.removeItem(PENDING_VOTE_KEY);
    return null;
  }
  if (parsed.comparisonId !== comparisonId) return null;

  storage.removeItem(PENDING_VOTE_KEY);
  return parsed.value as VoteValue;
}
```

- [ ] **Step 4: Create `src/lib/navigate.ts`**

```ts
/** Full-page navigation. Its own module so component tests can replace it. */
export function navigateTo(url: string): void {
  window.location.assign(url);
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/__tests__/pending-vote.test.ts` → PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/pending-vote.ts src/lib/navigate.ts src/lib/__tests__/pending-vote.test.ts
git commit -m "feat(votes): hold a signed-out vote across the sign-in round trip"
```

---

# Phase 2 — Features

### Task 11: Votes API — batch lookup, no account-age block, hub revalidation

**Files:**
- Modify: `src/app/api/votes/route.ts`
- Test: `src/app/api/votes/__tests__/route.test.ts`

- [ ] **Step 1: Write the failing tests**

Append inside `describe("POST /api/votes", ...)` in `src/app/api/votes/__tests__/route.test.ts`:

```ts
  // The hour-long wait stopped every first-time visitor from voting in the
  // session they signed up in. Rate limiting still applies.
  it("lets a brand-new account vote", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.user.findUnique.mockResolvedValue({ id: "user-1", createdAt: new Date() } as never);
    prismaMock.productComparison.findUnique.mockResolvedValue(mockApprovedComparison);
    prismaMock.vote.upsert.mockResolvedValue(mockVote);
    asMock(prismaMock.vote.groupBy).mockResolvedValue([] as never);
    prismaMock.productComparison.update.mockResolvedValue(mockApprovedComparison);

    const res = await POST(makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" }));

    expect(res.status).toBe(200);
  });

  it("revalidates the brand item hub when the comparison belongs to one", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.productComparison.findUnique.mockResolvedValue({
      ...mockApprovedComparison,
      brandItem: { slug: "general-mills-cheerios" },
    } as never);
    prismaMock.vote.upsert.mockResolvedValue(mockVote);
    asMock(prismaMock.vote.groupBy).mockResolvedValue([] as never);
    prismaMock.productComparison.update.mockResolvedValue(mockApprovedComparison);

    await POST(makePostRequest({ comparisonId: "comp-1", value: "SAME_QUALITY" }));

    expect(mockRevalidatePath).toHaveBeenCalledWith("/item/general-mills-cheerios");
  });
```

Append a new block at the end of the file:

```ts
describe("GET /api/votes?comparisonIds=", () => {
  beforeEach(() => vi.clearAllMocks());

  const batch = (ids: string) =>
    new NextRequest(`http://localhost/api/votes?comparisonIds=${ids}`, { method: "GET" });

  it("returns 401 when not authenticated", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const res = await GET(batch("a,b"));
    expect(res.status).toBe(401);
  });

  it("returns the reader's votes keyed by comparison, in one query", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    prismaMock.vote.findMany.mockResolvedValue([
      { comparisonId: "b", value: "CLOSE_ENOUGH" },
    ] as never);

    const res = await GET(batch("a,b,a"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ votes: { b: "CLOSE_ENOUGH" } });
    expect(prismaMock.vote.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1", comparisonId: { in: ["a", "b"] } },
      select: { comparisonId: true, value: true },
    });
  });

  it("rejects an empty or oversized list", async () => {
    mockGetServerSession.mockResolvedValue(mockSession);
    expect((await GET(batch(""))).status).toBe(400);
    const tooMany = Array.from({ length: 51 }, (_, i) => `id${i}`).join(",");
    expect((await GET(batch(tooMany))).status).toBe(400);
  });
});
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run src/app/api/votes/__tests__/route.test.ts`
Expected: FAIL — the new account gets 403; the hub is not revalidated; batch GET returns 400 "comparisonId is required".

- [ ] **Step 3: Replace `src/app/api/votes/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { computeVerdict } from "@/lib/verdict";
import { voteLimiter } from "@/lib/rate-limit";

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
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rateLimit = voteLimiter.check(session.user.id);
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
    where: { userId_comparisonId: { userId: session.user.id, comparisonId } },
    create: { userId: session.user.id, comparisonId, value: value as VoteValue },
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
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/api/votes/__tests__/route.test.ts` → PASS (old and new).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/votes/route.ts src/app/api/votes/__tests__/route.test.ts
git commit -m "feat(api): batch vote lookup, drop account-age block, revalidate hubs"
```

---

### Task 12: `VoteButtons` — grocery wording, signed-out tap, resume

**Files:**
- Rewrite: `src/components/comparison/VoteButtons.tsx`
- Modify: `src/components/comparison/__tests__/VoteButtons.test.tsx`

- [ ] **Step 1: Update the tests**

At the top of `src/components/comparison/__tests__/VoteButtons.test.tsx`, after the `next-auth/react` mock, add:

```ts
vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));
import { navigateTo } from "@/lib/navigate";
const mockNavigateTo = vi.mocked(navigateTo);
```

In `beforeEach`, add as the first line: `window.sessionStorage.clear();`

Delete the two tests `"invites an unauthenticated reader to share their experience"` and `"invites sharing while the session is loading"`. Replace them with:

```ts
  it("shows the buttons to a signed-out reader", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByRole("button", { name: /worked the same/i })).toBeEnabled();
  });

  it("disables the buttons while the session is loading", () => {
    mockUseSession.mockReturnValue({ data: null, status: "loading", update: vi.fn() });
    render(<VoteButtons comparisonId="cmp-1" />);
    expect(screen.getByRole("button", { name: /worked the same/i })).toBeDisabled();
  });
```

Append these tests before the final `});`:

```ts
  it("uses shopper wording for grocery", () => {
    render(<VoteButtons comparisonId="cmp-1" variant="grocery" />);
    expect(screen.getByText(/is the store brand worth it/i)).toBeInTheDocument();
    for (const name of [/^worth it$/i, /close enough/i, /stick with brand/i]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("holds a signed-out tap and sends the reader to sign in", () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });

    render(<VoteButtons comparisonId="cmp-1" variant="grocery" />);
    fireEvent.click(screen.getByRole("button", { name: /stick with brand/i }));

    expect(mockFetch).not.toHaveBeenCalled();
    const held = JSON.parse(window.sessionStorage.getItem("gon:pendingVote") ?? "{}");
    expect(held).toMatchObject({ comparisonId: "cmp-1", value: "NOT_WORTH_IT" });
    expect(mockNavigateTo).toHaveBeenCalledTimes(1);
    const target = mockNavigateTo.mock.calls[0][0];
    expect(target.startsWith("/auth/signin?callbackUrl=")).toBe(true);
    expect(decodeURIComponent(target)).toContain("#vote-cmp-1");
    vi.unstubAllGlobals();
  });

  it("casts a vote held from before sign-in and confirms it", async () => {
    window.sessionStorage.setItem(
      "gon:pendingVote",
      JSON.stringify({ comparisonId: "cmp-1", value: "NOT_WORTH_IT", at: Date.now() })
    );
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vote: null }) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" variant="grocery" />);

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/votes",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ comparisonId: "cmp-1", value: "NOT_WORTH_IT" }),
        })
      )
    );
    expect(await screen.findByText(/saved your vote/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem("gon:pendingVote")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("leaves a held vote for a different comparison alone", async () => {
    window.sessionStorage.setItem(
      "gon:pendingVote",
      JSON.stringify({ comparisonId: "other", value: "NOT_WORTH_IT", at: Date.now() })
    );
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ vote: null }) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(mockFetch).not.toHaveBeenCalledWith("/api/votes", expect.anything());
    expect(window.sessionStorage.getItem("gon:pendingVote")).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("sends the reader to sign in when the session has expired", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ vote: null }) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: "Unauthorized" }) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /close enough/i }));

    await waitFor(() => expect(mockNavigateTo).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });

  it("asks the reader to slow down when rate limited", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ vote: null }) })
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) });
    vi.stubGlobal("fetch", mockFetch);

    render(<VoteButtons comparisonId="cmp-1" />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /close enough/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/slow down/i);
    vi.unstubAllGlobals();
  });

  it("takes the reader's vote from its parent instead of looking it up", () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    const { rerender } = render(
      <VoteButtons comparisonId="cmp-1" variant="grocery" selfLookup={false} initialVote={null} />
    );
    expect(mockFetch).not.toHaveBeenCalled();

    rerender(
      <VoteButtons comparisonId="cmp-1" variant="grocery" selfLookup={false} initialVote="CLOSE_ENOUGH" />
    );
    expect(screen.getByRole("button", { name: /close enough/i })).toHaveAttribute("aria-pressed", "true");
    vi.unstubAllGlobals();
  });
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run src/components/comparison/__tests__/VoteButtons.test.tsx`
Expected: FAIL on the new tests (no grocery wording, no buttons when signed out, and so on).

- [ ] **Step 3: Replace `src/components/comparison/VoteButtons.tsx`**

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import type { VoteValue } from "@/lib/verdict";
import { VOTE_LABELS, type VoteVariant } from "@/lib/vote-labels";
import { getSessionStorage, savePendingVote, takePendingVote } from "@/lib/pending-vote";
import { navigateTo } from "@/lib/navigate";

interface VoteButtonsProps {
  comparisonId: string;
  variant?: VoteVariant;
  /**
   * When false, the parent supplies the reader's vote through `initialVote`
   * (a hub loads every row's vote in one request) and no lookup runs here.
   */
  selfLookup?: boolean;
  initialVote?: VoteValue | null;
  /** Hub rows: one tight row of buttons and no prompt. */
  compact?: boolean;
  initialVoteCounts?: {
    sameQuality: number;
    closeEnough: number;
    notWorthIt: number;
  };
}

const ORDER: VoteValue[] = ["SAME_QUALITY", "CLOSE_ENOUGH", "NOT_WORTH_IT"];

const STYLES: Record<VoteValue, { emoji: string; selectedClass: string; unselectedClass: string }> = {
  SAME_QUALITY: {
    emoji: "👍",
    selectedClass: "bg-emerald-50 border-emerald-300 text-emerald-700",
    unselectedClass:
      "bg-white border-gray-200 text-gray-500 hover:border-emerald-200 hover:text-emerald-600",
  },
  CLOSE_ENOUGH: {
    emoji: "🤷",
    selectedClass: "bg-amber-50 border-amber-300 text-amber-700",
    unselectedClass:
      "bg-white border-gray-200 text-gray-500 hover:border-amber-200 hover:text-amber-600",
  },
  NOT_WORTH_IT: {
    emoji: "👎",
    selectedClass: "bg-red-50 border-red-300 text-red-700",
    unselectedClass:
      "bg-white border-gray-200 text-gray-500 hover:border-red-200 hover:text-red-600",
  },
};

const PROMPTS: Record<VoteVariant, string> = {
  grocery: "Is the store brand worth it?",
  pharma: "Did the generic work for you?",
};

export function VoteButtons({
  comparisonId,
  variant = "pharma",
  selfLookup = true,
  initialVote = null,
  compact = false,
}: VoteButtonsProps) {
  const { data: session, status } = useSession();
  // undefined until the reader taps; after that their tap wins over any lookup.
  const [ownVote, setOwnVote] = useState<VoteValue | null | undefined>(undefined);
  const [lookedUp, setLookedUp] = useState<VoteValue | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const resumed = useRef(false);

  const currentVote: VoteValue | null =
    ownVote !== undefined ? ownVote : ((selfLookup ? lookedUp : null) ?? initialVote ?? null);

  // The page is served from the ISR cache and knows nothing about the reader,
  // so their existing vote is looked up here once the session resolves.
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId || !selfLookup) return;
    let cancelled = false;
    fetch(`/api/votes?comparisonId=${encodeURIComponent(comparisonId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { vote?: { value: VoteValue } | null } | null) => {
        if (!cancelled && data?.vote?.value) setLookedUp(data.vote.value);
      })
      .catch(() => {
        // A missing highlight is cosmetic; the reader can still vote.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, comparisonId, selfLookup]);

  function startSignIn(value: VoteValue) {
    savePendingVote(getSessionStorage(), { comparisonId, value });
    const returnTo = `${window.location.pathname}${window.location.search}#vote-${comparisonId}`;
    navigateTo(`/auth/signin?callbackUrl=${encodeURIComponent(returnTo)}`);
  }

  async function castVote(value: VoteValue, announce: boolean) {
    const previous = ownVote;
    setOwnVote(value);
    setError(null);
    setNotice(null);
    setIsLoading(true);

    try {
      const res = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comparisonId, value }),
      });

      if (res.ok) {
        if (announce) setNotice("Saved your vote");
        return;
      }

      setOwnVote(previous);
      if (res.status === 401) {
        startSignIn(value);
        return;
      }
      if (res.status === 429) {
        setError("Slow down a moment — too many votes in a row.");
        return;
      }
      let message = "Failed to save your vote. Please try again.";
      try {
        const data = await res.json();
        if (typeof data?.error === "string") message = data.error;
      } catch {
        // Keep the default message.
      }
      setError(message);
    } catch {
      setOwnVote(previous);
      setError("Network error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  // Back from sign-in with a vote held from before: cast it once.
  useEffect(() => {
    if (status !== "authenticated" || resumed.current) return;
    resumed.current = true;
    const pending = takePendingVote(getSessionStorage(), comparisonId);
    if (!pending) return;
    // Deferred so the optimistic state update does not run inside the effect body.
    void Promise.resolve().then(() => castVote(pending, true));
    // castVote is recreated every render; this must run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, comparisonId]);

  function handleClick(value: VoteValue) {
    if (isLoading || status === "loading") return;
    if (status !== "authenticated") {
      startSignIn(value);
      return;
    }
    if (value === currentVote) return;
    void castVote(value, false);
  }

  const labels = VOTE_LABELS[variant];
  const disabled = isLoading || status === "loading";

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {!compact && <p className="text-gray-500 text-sm font-medium">{PROMPTS[variant]}</p>}
      <div
        role="group"
        aria-label={PROMPTS[variant]}
        className={compact ? "flex gap-2" : "flex flex-col sm:flex-row gap-3"}
      >
        {ORDER.map((value) => {
          const style = STYLES[value];
          const isSelected = currentVote === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => handleClick(value)}
              disabled={disabled}
              aria-pressed={isSelected}
              className={`flex-1 flex items-center border font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed ${
                compact
                  ? "flex-row justify-center gap-1.5 rounded-xl px-2 py-2 text-xs sm:text-sm"
                  : "flex-col gap-1.5 rounded-2xl px-3 py-3 text-sm"
              } ${isSelected ? style.selectedClass : style.unselectedClass}`}
            >
              <span className={compact ? "text-base" : "text-xl"} aria-hidden="true">
                {style.emoji}
              </span>
              <span>{labels[value]}</span>
            </button>
          );
        })}
      </div>
      {status === "unauthenticated" && !compact && (
        <p className="text-gray-500 text-xs text-center">
          Tap to rate — we&apos;ll ask you to sign in first.
        </p>
      )}
      {notice && (
        <p role="status" className="text-emerald-700 text-xs text-center">
          {notice}
        </p>
      )}
      {error && (
        <p className="text-red-600 text-xs text-center" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the tests and lint**

Run: `npx vitest run src/components/comparison/__tests__/VoteButtons.test.tsx` → PASS.
Run: `npx eslint src/components/comparison/VoteButtons.tsx --max-warnings=0` → no output.

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/VoteButtons.tsx src/components/comparison/__tests__/VoteButtons.test.tsx
git commit -m "feat(vote): one-tap voting that survives sign-in, grocery wording"
```

---

### Task 13: Hub SEO helpers

**Files:**
- Modify: `src/lib/seo.ts`
- Test: `src/lib/__tests__/seo.test.ts` (append)

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/__tests__/seo.test.ts` (add `getHubMetadata, getHubJsonLd` to the existing import from `"../seo"`):

```ts
describe("getHubMetadata", () => {
  const hub = { slug: "general-mills-cheerios", name: "Cheerios", brand: "General Mills" };
  const alt = (brand: string, savings: number | null = null) => ({
    slug: `${brand.toLowerCase()}-vs-cheerios`,
    brand,
    productName: `${brand} Toasted Oats`,
    savings,
  });

  it("asks the shopper's question and names the store brands", () => {
    const meta = getHubMetadata(hub, [alt("Great Value", 40), alt("Kirkland Signature", 55)]);
    expect(meta.title).toBe(
      "Is store-brand General Mills Cheerios worth it? Great Value, Kirkland Signature | GenericOrNot"
    );
    expect(meta.description).toBe(
      "2 store-brand alternatives to General Mills Cheerios, saving up to 55%. See which ones shoppers say are worth it."
    );
    expect(meta.alternates?.canonical).toBe("https://genericornot.com/item/general-mills-cheerios");
  });

  it("lists at most three store brands, then '& more'", () => {
    const meta = getHubMetadata(hub, [alt("A"), alt("B"), alt("C"), alt("D")]);
    expect(meta.title).toContain("A, B, C & more |");
  });

  it("invites a first submission when there are no alternatives", () => {
    const meta = getHubMetadata(hub, []);
    expect(meta.title).toBe("Is store-brand General Mills Cheerios worth it? | GenericOrNot");
    expect(meta.description).toMatch(/know a store-brand alternative/i);
  });
});

describe("getHubJsonLd", () => {
  it("is an ItemList of the alternatives and never an aggregate rating", () => {
    const ld = getHubJsonLd(
      { slug: "general-mills-cheerios", name: "Cheerios", brand: "General Mills" },
      [{ slug: "gv-oats", brand: "Great Value", productName: "Great Value Toasted Oats", savings: 40 }]
    ) as Record<string, unknown>;

    expect(ld["@type"]).toBe("ItemList");
    expect(ld.numberOfItems).toBe(1);
    expect(ld.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        url: "https://genericornot.com/compare/gv-oats",
        name: "Great Value Toasted Oats",
      },
    ]);
    expect(JSON.stringify(ld)).not.toContain("aggregateRating");
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/__tests__/seo.test.ts` → FAIL (not exported).

- [ ] **Step 3: Append to `src/lib/seo.ts`**

```ts
interface HubForSeo {
  slug: string;
  name: string;
  brand: string;
}

interface AlternativeForSeo {
  slug: string;
  brand: string;
  productName: string;
  savings: number | null;
}

export function getHubMetadata(
  hub: HubForSeo,
  alternatives: ReadonlyArray<AlternativeForSeo>
): Metadata {
  const display = brandedName(hub.brand, hub.name);
  const storeBrands = [...new Set(alternatives.map((a) => a.brand))];
  const named =
    storeBrands.length > 3
      ? `${storeBrands.slice(0, 3).join(", ")} & more`
      : storeBrands.join(", ");
  const title = named
    ? `Is store-brand ${display} worth it? ${named} | GenericOrNot`
    : `Is store-brand ${display} worth it? | GenericOrNot`;

  const savings = alternatives.map((a) => a.savings).filter((s): s is number => s !== null);
  const best = savings.length ? Math.max(...savings) : null;
  const n = alternatives.length;
  const description =
    n === 0
      ? `Know a store-brand alternative to ${display}? Add it and tell shoppers whether it's worth it.`
      : `${n} store-brand alternative${n === 1 ? "" : "s"} to ${display}${
          best !== null && best > 0 ? `, saving up to ${best}%` : ""
        }. See which ones shoppers say are worth it.`;

  const url = `${BASE_URL}/item/${hub.slug}`;

  return {
    title,
    description,
    openGraph: { title, description, url, type: "website", siteName: "GenericOrNot" },
    twitter: { card: "summary", title, description },
    alternates: { canonical: url },
  };
}

/** An ItemList of alternatives. Never an aggregateRating — see CLAUDE.md. */
export function getHubJsonLd(
  hub: HubForSeo,
  alternatives: ReadonlyArray<AlternativeForSeo>
): object {
  const display = brandedName(hub.brand, hub.name);
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Store-brand alternatives to ${display}`,
    url: `${BASE_URL}/item/${hub.slug}`,
    numberOfItems: alternatives.length,
    itemListElement: alternatives.map((a, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${BASE_URL}/compare/${a.slug}`,
      name: brandedName(a.brand, a.productName),
    })),
  };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/__tests__/seo.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/seo.ts src/lib/__tests__/seo.test.ts
git commit -m "feat(seo): hub titles, descriptions, and ItemList JSON-LD"
```

---

### Task 14: Hub data loaders and components

**Files:**
- Create: `src/lib/hub-queries.ts`
- Create: `src/components/hub/BrandItemCard.tsx`, `src/components/hub/AlternativeRow.tsx`, `src/components/hub/HubAlternatives.tsx`
- Test: `src/lib/__tests__/hub-queries.test.ts`, `src/components/hub/__tests__/BrandItemCard.test.tsx`, `src/components/hub/__tests__/HubAlternatives.test.tsx`

- [ ] **Step 1: Write the failing tests**

`src/lib/__tests__/hub-queries.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeComparison } from "@/test/fixtures";
import { getHubCards } from "../hub-queries";

describe("getHubCards", () => {
  beforeEach(() => vi.clearAllMocks());

  it("only lists approved hubs that have an approved alternative", async () => {
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);
    await getHubCards({ categoryId: "cat-1" }, 10);

    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          categoryId: "cat-1",
          status: "APPROVED",
          alternatives: { some: { status: "APPROVED" } },
        },
        take: 10,
      })
    );
  });

  it("summarises rows into cards", async () => {
    prismaMock.brandItem.findMany.mockResolvedValue([
      {
        ...makeBrandItem(),
        category: { icon: "🛒" },
        alternatives: [{ ...makeComparison({ id: "a1" }), votes: [{ value: "SAME_QUALITY" }] }],
      },
    ] as never);

    const cards = await getHubCards({}, 10);

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ slug: "general-mills-cheerios", alternativeCount: 1, totalVotes: 1 });
  });

  it("returns nothing when the database is unavailable", async () => {
    prismaMock.brandItem.findMany.mockRejectedValue(new Error("down") as never);
    await expect(getHubCards({}, 10)).resolves.toEqual([]);
  });
});
```

`src/components/hub/__tests__/BrandItemCard.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { BrandItemCard } from "../BrandItemCard";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

describe("BrandItemCard", () => {
  const base = {
    slug: "general-mills-cheerios",
    name: "Cheerios",
    brand: "General Mills",
    categoryIcon: "🛒",
    alternativeCount: 2,
    bestSavings: 40,
  };

  it("links to the hub and leads with the name brand", () => {
    render(<BrandItemCard {...base} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/item/general-mills-cheerios");
    expect(screen.getByRole("heading", { name: "General Mills Cheerios" })).toBeInTheDocument();
    expect(screen.getByText("2 store brands")).toBeInTheDocument();
    expect(screen.getByText("Save up to 40%")).toBeInTheDocument();
  });

  it("shows the top alternative's community read", () => {
    render(
      <BrandItemCard
        {...base}
        topAlternative={{ brand: "Great Value", read: { kind: "early", total: 3, top: "SAME_QUALITY", topCount: 2 } }}
      />
    );
    expect(screen.getByText("Great Value")).toBeInTheDocument();
    expect(screen.getByText(/early read: 2 of 3 say worth it/i)).toBeInTheDocument();
  });

  it("hides savings that are not savings", () => {
    render(<BrandItemCard {...base} bestSavings={-5} />);
    expect(screen.queryByText(/save up to/i)).not.toBeInTheDocument();
  });
});
```

If `Card` renders its own `next/link` that the mock above does not reach (the link assertion fails), read `src/components/ui/Card.tsx` and match its import in the mock; do not change `Card`.

`src/components/hub/__tests__/HubAlternatives.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { HubAlternatives } from "../HubAlternatives";
import { toAlternativeView } from "@/lib/hub";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { useSession } from "next-auth/react";
const mockUseSession = vi.mocked(useSession);

const view = (id: string, brand: string) =>
  toAlternativeView({
    id,
    slug: `${id}-slug`,
    genericProductName: `${brand} Toasted Oats`,
    genericBrand: brand,
    genericStore: "Walmart",
    genericPrice: 2,
    nameBrand: "General Mills",
    nameBrandPrice: 4,
    equivalenceBasis: "UNVERIFIED",
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    votes: [],
  });

describe("HubAlternatives", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.sessionStorage.clear();
  });

  it("loads the reader's votes for every row in one request", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", role: "USER", username: "u" }, expires: "2099-01-01" },
      status: "authenticated",
      update: vi.fn(),
    } as never);
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ votes: { a2: "CLOSE_ENOUGH" } }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<HubAlternatives alternatives={[view("a1", "Great Value"), view("a2", "Kirkland")]} />);

    await waitFor(() => {
      const pressed = screen
        .getAllByRole("button", { name: /close enough/i })
        .map((b) => b.getAttribute("aria-pressed"));
      expect(pressed).toEqual(["false", "true"]);
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(`/api/votes?comparisonIds=${encodeURIComponent("a1,a2")}`);
    vi.unstubAllGlobals();
  });

  it("does not look anything up for a signed-out reader", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(<HubAlternatives alternatives={[view("a1", "Great Value")]} />);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Great Value Toasted Oats" })).toBeInTheDocument();
    expect(screen.getByText(/no ratings yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /details & evidence/i })).toHaveAttribute("href", "/compare/a1-slug");
    vi.unstubAllGlobals();
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/lib/__tests__/hub-queries.test.ts src/components/hub`
Expected: FAIL (modules missing).

- [ ] **Step 3: Create `src/lib/hub-queries.ts`**

```ts
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { summarizeHub, type HubCardData } from "@/lib/hub";

const approvedAlternatives = {
  where: { status: "APPROVED" as const },
  include: { votes: { select: { value: true } } },
  orderBy: { createdAt: "asc" as const },
};

/** One hub with its approved alternatives. cache() dedupes metadata + page. */
export const getHub = cache(async function getHub(slug: string) {
  try {
    return await prisma.brandItem.findUnique({
      where: { slug },
      include: { category: true, alternatives: approvedAlternatives },
    });
  } catch {
    return null;
  }
});

/** Cards for listings: approved hubs with at least one approved alternative. */
export async function getHubCards(
  where: Prisma.BrandItemWhereInput,
  take: number
): Promise<HubCardData[]> {
  try {
    const rows = await prisma.brandItem.findMany({
      where: { ...where, status: "APPROVED", alternatives: { some: { status: "APPROVED" } } },
      orderBy: { createdAt: "desc" },
      take,
      include: { category: { select: { icon: true } }, alternatives: approvedAlternatives },
    });
    return rows.map(summarizeHub);
  } catch {
    return [];
  }
}
```

- [ ] **Step 4: Create `src/components/hub/BrandItemCard.tsx`**

```tsx
import { Card } from "@/components/ui/Card";
import { ProductIcon } from "@/components/ui/ProductIcon";
import { brandedName } from "@/lib/seo";
import { formatCommunityRead } from "@/lib/vote-labels";
import type { CommunityRead } from "@/lib/verdict";

export interface BrandItemCardProps {
  slug: string;
  name: string;
  brand: string;
  categoryIcon: string;
  alternativeCount: number;
  bestSavings: number | null;
  topAlternative?: { brand: string; read: CommunityRead } | null;
}

export function BrandItemCard({
  slug,
  name,
  brand,
  categoryIcon,
  alternativeCount,
  bestSavings,
  topAlternative = null,
}: BrandItemCardProps) {
  return (
    <Card href={`/item/${slug}`} className="p-5 flex flex-col gap-4 h-full">
      <div className="flex items-start gap-3">
        <ProductIcon icon={categoryIcon} brandName={brand} size="sm" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-gray-900 leading-snug line-clamp-2">
            {brandedName(brand, name)}
          </h3>
          <p className="mt-0.5 text-sm text-gray-600">
            {alternativeCount} store brand{alternativeCount === 1 ? "" : "s"}
          </p>
        </div>
        {bestSavings !== null && bestSavings > 0 && (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            Save up to {bestSavings}%
          </span>
        )}
      </div>
      {topAlternative && (
        <p className="mt-auto border-t border-gray-100 pt-3 text-sm text-gray-700">
          <span className="font-medium">{topAlternative.brand}</span>
          <span className="text-gray-500"> · {formatCommunityRead(topAlternative.read)}</span>
        </p>
      )}
    </Card>
  );
}
```

- [ ] **Step 5: Create `src/components/hub/AlternativeRow.tsx`**

```tsx
import Link from "next/link";
import { VoteButtons } from "@/components/comparison/VoteButtons";
import { brandedName } from "@/lib/seo";
import { formatCommunityRead } from "@/lib/vote-labels";
import type { AlternativeView } from "@/lib/hub";
import type { VoteValue } from "@/lib/verdict";

interface AlternativeRowProps {
  alternative: AlternativeView;
  myVote: VoteValue | null;
}

export function AlternativeRow({ alternative: a, myVote }: AlternativeRowProps) {
  return (
    // The id is the return anchor after sign-in (see VoteButtons).
    <article id={`vote-${a.id}`} className="glass rounded-2xl p-5 space-y-4 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-gray-900">
            {brandedName(a.brand, a.productName)}
          </h3>
          <p className="text-sm text-gray-600">
            {a.store}
            {a.price !== null && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">${a.price.toFixed(2)}</span>
              </>
            )}
          </p>
        </div>
        {a.savings !== null && a.savings > 0 && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700">
            Save {a.savings}%
          </span>
        )}
      </div>

      {a.fact && (
        <p className="text-sm text-gray-700">
          <span className="font-medium">{a.fact.headline}</span>
          {a.fact.sourceUrl && (
            <>
              {" "}
              <a
                href={a.fact.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0d1b4a] underline"
              >
                Source
              </a>
            </>
          )}
        </p>
      )}

      <p className="text-sm text-gray-600">{formatCommunityRead(a.read, "grocery")}</p>

      <VoteButtons
        comparisonId={a.id}
        variant="grocery"
        selfLookup={false}
        initialVote={myVote}
        compact
      />

      <Link
        href={`/compare/${a.slug}`}
        className="inline-block text-sm font-medium text-[#0d1b4a] hover:underline"
      >
        Details &amp; evidence &rarr;
      </Link>
    </article>
  );
}
```

- [ ] **Step 6: Create `src/components/hub/HubAlternatives.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { AlternativeRow } from "./AlternativeRow";
import type { AlternativeView } from "@/lib/hub";
import type { VoteValue } from "@/lib/verdict";

// Matches the API's batch limit.
const MAX_LOOKUP = 50;

export function HubAlternatives({ alternatives }: { alternatives: AlternativeView[] }) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const [myVotes, setMyVotes] = useState<Record<string, VoteValue>>({});
  const ids = alternatives
    .slice(0, MAX_LOOKUP)
    .map((a) => a.id)
    .join(",");

  // The hub is ISR-cached for everyone, so the reader's own votes are fetched
  // here — once for the whole list rather than once per row.
  useEffect(() => {
    if (!userId || !ids) return;
    let cancelled = false;
    fetch(`/api/votes?comparisonIds=${encodeURIComponent(ids)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { votes?: Record<string, VoteValue> } | null) => {
        if (!cancelled && data?.votes) setMyVotes(data.votes);
      })
      .catch(() => {
        // Missing highlights are cosmetic; voting still works.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, ids]);

  return (
    <ol className="space-y-4">
      {alternatives.map((alternative) => (
        <li key={alternative.id}>
          <AlternativeRow alternative={alternative} myVote={myVotes[alternative.id] ?? null} />
        </li>
      ))}
    </ol>
  );
}
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/lib/__tests__/hub-queries.test.ts src/components/hub` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 8: Commit**

```bash
git add src/lib/hub-queries.ts src/lib/__tests__/hub-queries.test.ts src/components/hub
git commit -m "feat(hub): data loaders, brand item card, and alternative list"
```

---

### Task 15: Hub page `/item/[slug]`

**Files:**
- Create: `src/app/item/[slug]/page.tsx`
- Test: `src/app/item/[slug]/__tests__/page.test.tsx`

- [ ] **Step 1: Write the failing tests**

```tsx
import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeComparison } from "@/test/fixtures";

const { getServerSession } = vi.hoisted(() => ({ getServerSession: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
const { NotFoundSignal } = vi.hoisted(() => ({ NotFoundSignal: class NotFoundSignal extends Error {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundSignal("NEXT_NOT_FOUND");
  },
}));

import BrandItemPage, { generateMetadata } from "../page";

function hub(overrides: Record<string, unknown> = {}) {
  return {
    ...makeBrandItem(),
    category: { id: "cat-1", name: "Grocery", slug: "grocery", icon: "🛒", comparisonCount: 0 },
    alternatives: [
      {
        ...makeComparison({
          id: "a1",
          slug: "great-value-toasted-oats-vs-cheerios",
          genericProductName: "Great Value Toasted Oats",
          genericBrand: "Great Value",
          genericPrice: 2,
          nameBrandPrice: 4,
        }),
        votes: [{ value: "SAME_QUALITY" }],
      },
    ],
    ...overrides,
  };
}

const params = (slug = "general-mills-cheerios") => ({ params: Promise.resolve({ slug }) });

describe("BrandItemPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists each store brand with one-tap rating and an add link", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);

    render(await BrandItemPage(params()));

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/General Mills Cheerios/);
    expect(screen.getByRole("heading", { name: "Great Value Toasted Oats" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^worth it$/i })).toBeInTheDocument();
    expect(screen.getByText(/early read: 1 of 1 say worth it/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /add it/i })).toHaveAttribute(
      "href",
      "/submit?brandItem=general-mills-cheerios"
    );
  });

  it("never reads the session on the server, so ISR holds", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);
    await BrandItemPage(params());
    await generateMetadata(params());
    expect(getServerSession).not.toHaveBeenCalled();
  });

  it("returns a real 404 for an unknown or unapproved hub", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(null);
    await expect(generateMetadata(params("nope"))).rejects.toBeInstanceOf(NotFoundSignal);

    prismaMock.brandItem.findUnique.mockResolvedValue(hub({ status: "PENDING" }) as never);
    await expect(generateMetadata(params())).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it("is indexable with alternatives and noindex without", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);
    expect((await generateMetadata(params())).robots).toBeUndefined();

    prismaMock.brandItem.findUnique.mockResolvedValue(hub({ alternatives: [] }) as never);
    expect((await generateMetadata(params())).robots).toMatchObject({ index: false });
  });

  it("emits ItemList JSON-LD with no aggregate rating", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub() as never);
    const { container } = render(await BrandItemPage(params()));
    const ld = container.querySelector('script[type="application/ld+json"]')?.innerHTML ?? "";
    expect(ld).toContain('"ItemList"');
    expect(ld).not.toContain("aggregateRating");
  });

  it("invites the first store brand when none are listed", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(hub({ alternatives: [] }) as never);
    render(await BrandItemPage(params()));
    expect(screen.getByText(/no store brands listed yet/i)).toBeInTheDocument();
  });
});
```

`getHub` is wrapped in React `cache()`, which is a no-op in the test environment (see the note in `src/app/compare/[slug]/__tests__/page-caching.test.tsx`), so each call reaches the mock.

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run "src/app/item/[slug]/__tests__/page.test.tsx"` → FAIL (page missing).

- [ ] **Step 3: Create `src/app/item/[slug]/page.tsx`**

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getHub } from "@/lib/hub-queries";
import { rankAlternatives, toAlternativeView } from "@/lib/hub";
import { brandedName, getHubJsonLd, getHubMetadata, serializeJsonLd } from "@/lib/seo";
import { ProductIcon } from "@/components/ui/ProductIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { HubAlternatives } from "@/components/hub/HubAlternatives";

// Like the comparison page, this must never read cookies or headers: doing so
// opts the route out of ISR. Readers' own votes load client-side.
export const revalidate = 60;

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function loadHub(slug: string) {
  const hub = await getHub(slug);
  // Also raised from generateMetadata, which resolves before the response
  // starts streaming — otherwise a missing hub could only ever be a soft 404.
  if (!hub || hub.status !== "APPROVED") notFound();
  return { hub, alternatives: rankAlternatives(hub.alternatives.map(toAlternativeView)) };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { hub, alternatives } = await loadHub(slug);
  const metadata = getHubMetadata(hub, alternatives);
  // A hub with no store brands has nothing to offer a searcher yet.
  return alternatives.length === 0
    ? { ...metadata, robots: { index: false, follow: true } }
    : metadata;
}

export default async function BrandItemPage({ params }: PageProps) {
  const { slug } = await params;
  const { hub, alternatives } = await loadHub(slug);
  const display = brandedName(hub.brand, hub.name);
  const jsonLd = getHubJsonLd(hub, alternatives);
  const addHref = `/submit?brandItem=${encodeURIComponent(hub.slug)}`;
  const count = alternatives.length;

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <div className="mx-auto max-w-3xl px-4 md:px-6 py-12 space-y-8">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
            <li>
              <Link href="/" className="transition-colors hover:text-gray-900">
                Home
              </Link>
            </li>
            <li aria-hidden="true" className="text-gray-300">
              /
            </li>
            <li>
              <Link
                href={`/categories/${hub.category.slug}`}
                className="transition-colors hover:text-gray-900"
              >
                {hub.category.name}
              </Link>
            </li>
            <li aria-hidden="true" className="text-gray-300">
              /
            </li>
            <li aria-current="page" className="max-w-[16rem] truncate text-gray-700">
              {display}
            </li>
          </ol>
        </nav>

        <header className="flex items-start gap-4">
          <ProductIcon icon={hub.category.icon} brandName={hub.brand} size="lg" className="shrink-0" />
          <div className="min-w-0">
            <p className="text-sm text-gray-600">
              {hub.brand}
              {hub.size ? ` · ${hub.size}` : ""}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[#0d1b4a]">
              Is store-brand {display} <span className="font-serif italic">worth it?</span>
            </h1>
            <p className="mt-2 text-gray-600">
              {count === 0
                ? "No store-brand versions listed yet."
                : `${count} store-brand version${count === 1 ? "" : "s"}, rated by shoppers.`}
            </p>
          </div>
        </header>

        {count === 0 ? (
          <EmptyState
            icon="🛒"
            title="No store brands listed yet"
            description={`Know a store-brand version of ${display}? Add it and be the first to rate it.`}
            action={{ label: "Add a store brand", href: addHref }}
          />
        ) : (
          <>
            <HubAlternatives alternatives={alternatives} />
            <p className="text-sm text-gray-600">
              Know another store version?{" "}
              <Link href={addHref} className="font-medium text-[#0d1b4a] hover:underline">
                Add it &rarr;
              </Link>
            </p>
          </>
        )}

        <p className="text-xs text-gray-500">
          Prices are community-reported and may vary by location.
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/item/[slug]/__tests__/page.test.tsx"` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add "src/app/item/[slug]"
git commit -m "feat(item): brand item hub page with one-tap rating per store brand"
```

---

### Task 16: Pair page — hub link, grocery wording, indexing rule

**Files:**
- Modify: `src/app/compare/[slug]/page.tsx`
- Modify: `src/app/compare/[slug]/__tests__/page.test.tsx`

- [ ] **Step 1: Update and add tests**

In `src/app/compare/[slug]/__tests__/page.test.tsx`, add near the other mocks: `vi.mock("@/lib/navigate", () => ({ navigateTo: vi.fn() }));`

Replace the test `"renders a non-pharma comparison without claiming an answer"` with:

```ts
  // Grocery's answer is the community's. Leading a grocery page with "we
  // haven't verified this" undersells it; the banner stays for pharma.
  it("does not lead a grocery page with a 'not verified' banner", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const { container } = await renderPage();

    expect(container.textContent).not.toMatch(/haven't verified/i);
  });

  it("links a grocery alternative back to its brand item hub", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        brandItem: {
          slug: "bumble-bee-chunk-light-tuna",
          name: "Chunk Light Tuna",
          brand: "Bumble Bee",
          status: "APPROVED",
        },
      }) as never
    );

    const { container } = await renderPage();
    const hubLinks = [...container.querySelectorAll('a[href="/item/bumble-bee-chunk-light-tuna"]')];

    expect(hubLinks.length).toBeGreaterThan(0);
    expect(container.textContent).toMatch(/all bumble bee chunk light tuna store brands/i);
  });

  it("asks grocery shoppers whether the store brand is worth it", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter() as never
    );

    const { container } = await renderPage();

    expect(container.textContent).toMatch(/is the store brand worth it/i);
  });
```

After the existing test `"allows indexing once the answer is sourced"`, add:

```ts
  it("allows indexing a grocery page once five real votes back it", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      comparisonWithStaleCounter({
        votes: [
          { value: "SAME_QUALITY" },
          { value: "SAME_QUALITY" },
          { value: "SAME_QUALITY" },
          { value: "CLOSE_ENOUGH" },
          { value: "NOT_WORTH_IT" },
        ],
      }) as never
    );

    const meta = await generateMetadata({ params: Promise.resolve({ slug: "x" }) });

    expect(meta.robots).toBeUndefined();
  });
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run "src/app/compare/[slug]/__tests__"` → FAIL on the new tests.

- [ ] **Step 3: Edit `src/app/compare/[slug]/page.tsx`**

(a) Change `import { getComparisonMetadata, getComparisonJsonLd } from "@/lib/seo";` to:

```ts
import { brandedName, getComparisonMetadata, getComparisonJsonLd } from "@/lib/seo";
```

(b) In `getComparison`, inside `include: { ... }`, after `category: true,` add:

```ts
        brandItem: { select: { slug: true, name: true, brand: true, status: true } },
```

(c) In `generateMetadata`, replace:

```ts
  if (!hasSourcedAnswer) {
    return { ...metadata, robots: { index: false, follow: true } };
  }
```

with:

```ts
  // Grocery has no sourced answer to give, but five real ratings are one.
  const hasCommunityAnswer = live.totalVotes >= 5;

  if (!hasSourcedAnswer && !hasCommunityAnswer) {
    return { ...metadata, robots: { index: false, follow: true } };
  }
```

(d) In the page body, after `const isPharma = comparison.activeIngredient !== null;` add:

```ts
  const hub = comparison.brandItem?.status === "APPROVED" ? comparison.brandItem : null;
  const hubName = hub ? brandedName(hub.brand, hub.name) : null;
```

(e) In the breadcrumb `<ol>`, insert immediately before the last separator `<li aria-hidden="true" className="text-gray-300">/</li>` (the one followed by the `aria-current="page"` item):

```tsx
            {hub && (
              <>
                <li aria-hidden="true" className="text-gray-300">
                  /
                </li>
                <li>
                  <Link href={`/item/${hub.slug}`} className="transition-colors hover:text-gray-900">
                    {hubName}
                  </Link>
                </li>
              </>
            )}
```

(f) Directly after the closing `</nav>` of the breadcrumb, add:

```tsx
        {hub && (
          <p className="mb-6">
            <Link
              href={`/item/${hub.slug}`}
              className="text-sm font-medium text-[#0d1b4a] hover:underline"
            >
              &larr; All {hubName} store brands
            </Link>
          </p>
        )}
```

(g) Replace `<EquivalenceSignal result={equivalence} />` with:

```tsx
            {(isPharma || equivalence.basis !== "UNVERIFIED") && (
              <EquivalenceSignal result={equivalence} />
            )}
```

(h) In the sidebar, replace the `<VoteButtons ... />` element with:

```tsx
              <VoteButtons
                comparisonId={comparison.id}
                variant={isPharma ? "pharma" : "grocery"}
                initialVoteCounts={voteCounts}
              />
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/compare/[slug]/__tests__"` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add "src/app/compare/[slug]/page.tsx" "src/app/compare/[slug]/__tests__/page.test.tsx"
git commit -m "feat(compare): link alternatives to their hub; grocery wording and indexing"
```

---

### Task 17: Grocery-first homepage

**Files:**
- Create: `src/lib/popular-searches.ts`, `src/lib/__tests__/popular-searches.test.ts`
- Modify: `src/components/home/TrendingSection.tsx`
- Modify: `src/app/page.tsx`
- Rewrite: `src/app/__tests__/page.test.tsx`

- [ ] **Step 1: Write the suggestion test**

`src/lib/__tests__/popular-searches.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { POPULAR_SEARCHES } from "../popular-searches";

// Suggestions have shipped before that led to empty results pages. Each one
// must match a seeded grocery or household item.
describe("POPULAR_SEARCHES", () => {
  const seed = readFileSync(join(process.cwd(), "prisma/seed.ts"), "utf8").toLowerCase();
  const productNames = [...seed.matchAll(/namebrandproductname: "([^"]+)"/g)].map((m) => m[1]);

  it.each(POPULAR_SEARCHES.map((s) => [s.label, s.query]))(
    "%s resolves to a seeded item",
    (_label, query) => {
      expect(productNames.some((name) => name.includes(query))).toBe(true);
    }
  );

  it("suggests groceries, not drugs", () => {
    expect(POPULAR_SEARCHES.map((s) => s.query)).not.toContain("ibuprofen");
  });
});
```

- [ ] **Step 2: Create `src/lib/popular-searches.ts`**

```ts
/**
 * Homepage search suggestions. Each must resolve to a published brand item —
 * a test checks them against the seed.
 */
export const POPULAR_SEARCHES = [
  { label: "Coffee", query: "coffee" },
  { label: "Ketchup", query: "ketchup" },
  { label: "Tuna", query: "tuna" },
  { label: "Yogurt", query: "yogurt" },
  { label: "Flour", query: "flour" },
  { label: "Spaghetti", query: "spaghetti" },
];
```

Run: `npx vitest run src/lib/__tests__/popular-searches.test.ts` → PASS.

- [ ] **Step 3: Give `TrendingSection` a configurable heading**

In `src/components/home/TrendingSection.tsx`, replace the props interface and the first lines of the component:

```tsx
interface TrendingSectionProps {
  comparisons: TrendingComparison[];
  title?: string;
  viewAllHref?: string;
  limit?: number;
}

export function TrendingSection({
  comparisons,
  title = "Verified Comparisons",
  viewAllHref = "/categories",
  limit = 6,
}: TrendingSectionProps) {
  const top6 = comparisons.slice(0, limit);
```

Replace the heading text `Verified Comparisons` inside the `<h2>` with `{title}`, and the `href="/categories"` on the "View all" link with `href={viewAllHref}`.

Run: `npx vitest run src/components/home/__tests__/TrendingSection.test.tsx` → PASS (defaults unchanged).

- [ ] **Step 4: Rewrite the homepage tests**

Replace `src/app/__tests__/page.test.tsx` with:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    productComparison: { findMany: vi.fn().mockResolvedValue([]) },
    category: { findMany: vi.fn().mockResolvedValue([]) },
    evidence: { findMany: vi.fn().mockResolvedValue([]) },
    brandItem: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  usePathname: vi.fn(() => "/"),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import Home from "../page";
import { prisma } from "@/lib/db";

const hubRow = (slug: string, votes: number) => ({
  slug,
  name: slug,
  brand: "Brand",
  category: { icon: "🛒" },
  alternatives: [
    {
      id: `${slug}-a`,
      slug: `${slug}-a`,
      genericProductName: "Store",
      genericBrand: "Store",
      genericStore: "Walmart",
      genericPrice: 1,
      nameBrand: "Brand",
      nameBrandPrice: 2,
      equivalenceBasis: "UNVERIFIED",
      equivalenceSource: null,
      equivalenceSourceUrl: null,
      votes: Array.from({ length: votes }, () => ({ value: "SAME_QUALITY" })),
    },
  ],
});

describe("Homepage", () => {
  beforeEach(() => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([] as never);
  });

  it("asks the shopper's question", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/is the store brand/i);
  });

  it("suggests groceries", async () => {
    const { container } = render(await Home());
    expect(container.textContent).toMatch(/ketchup/i);
    expect(container.textContent).not.toMatch(/ibuprofen/i);
  });

  it("renders the search bar", async () => {
    render(await Home());
    expect(screen.getByRole("search")).toBeInTheDocument();
  });

  it("shows recently added brand items as hub cards", async () => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([hubRow("heinz-ketchup", 0)] as never);
    const { container } = render(await Home());
    expect(screen.getByRole("heading", { name: /recently added/i })).toBeInTheDocument();
    expect(container.querySelector('a[href="/item/heinz-ketchup"]')).not.toBeNull();
  });

  it("does not headline a most-rated section when nothing has votes", async () => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([hubRow("heinz-ketchup", 0)] as never);
    render(await Home());
    expect(screen.queryByRole("heading", { name: /most rated/i })).not.toBeInTheDocument();
  });

  it("shows most-rated brand items once real votes exist", async () => {
    vi.mocked(prisma.brandItem.findMany).mockResolvedValue([
      hubRow("quiet", 0),
      hubRow("popular", 3),
    ] as never);
    render(await Home());
    expect(screen.getByRole("heading", { name: /most rated/i })).toBeInTheDocument();
  });

  it("keeps a pharmacy section for FDA-verified generics", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { name: /pharmacy/i })).toBeInTheDocument();
  });

  it("counts published comparisons rather than a stale stored counter", async () => {
    vi.mocked(prisma.category.findMany).mockResolvedValueOnce([
      { id: "c1", name: "Grocery", slug: "grocery", icon: "🛒", comparisonCount: 33, _count: { comparisons: 2 } },
    ] as never);
    const { container } = render(await Home());
    expect(container.textContent).not.toContain("33");
  });

  it("renders categories and recent contributions", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { name: /browse by category/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /recent contributions/i })).toBeInTheDocument();
  });
});
```

Run: `npx vitest run src/app/__tests__/page.test.tsx` → FAIL (old homepage).

- [ ] **Step 5: Update `src/app/page.tsx`**

(a) Replace everything above `async function getTrendingComparisons` (imports, `revalidate`, and the `POPULAR_SEARCHES` constant with its comment) with:

```tsx
import { prisma } from "@/lib/db";
import { SearchBar } from "@/components/layout/SearchBar";
import { TrendingSection } from "@/components/home/TrendingSection";
import { CategoryGrid } from "@/components/category/CategoryGrid";
import { RecentActivity } from "@/components/home/RecentActivity";
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { getHubCards } from "@/lib/hub-queries";
import { POPULAR_SEARCHES } from "@/lib/popular-searches";
import { PHARMA_CATEGORY_SLUGS } from "@/lib/integrity";
import Link from "next/link";
import type { HubCardData } from "@/lib/hub";

export const revalidate = 120;
```

(b) Rename `getTrendingComparisons` to `getPharmacyComparisons`. Replace its `where: { ... }` and the comments above it with:

```ts
      where: {
        status: "APPROVED",
        equivalenceBasis: { not: "UNVERIFIED" },
        category: { slug: { in: [...PHARMA_CATEGORY_SLUGS] } },
      },
```

and change its `take: 6` to `take: 3`.

(c) Delete the function `getRecentlyVerified` entirely.

(d) Add after `getRecentComparisons`:

```tsx
async function getHubSections(): Promise<{ recent: HubCardData[]; mostRated: HubCardData[] }> {
  // Newest 60 is plenty at launch; most-rated is derived from live Vote rows.
  const hubs = await getHubCards({}, 60);
  const mostRated = hubs
    .filter((h) => h.totalVotes > 0)
    .sort((a, b) => b.totalVotes - a.totalVotes)
    .slice(0, 6);
  return { recent: hubs.slice(0, 8), mostRated };
}

function HubGrid({ id, title, hubs }: { id: string; title: string; hubs: HubCardData[] }) {
  return (
    <section aria-labelledby={id}>
      <div className="accent-line">
        <h2 id={id} className="text-2xl font-semibold text-gray-900 tracking-tight">
          {title}
        </h2>
      </div>
      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {hubs.map((hub) => (
          <BrandItemCard key={hub.slug} {...hub} />
        ))}
      </div>
    </section>
  );
}
```

(e) Replace the whole `export default async function Home() { ... }` with:

```tsx
export default async function Home() {
  const [pharmacy, categories, recentEvidence, recentComparisons, hubs] = await Promise.all([
    getPharmacyComparisons(),
    getCategories(),
    getRecentEvidence(),
    getRecentComparisons(),
    getHubSections(),
  ]);

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden py-24 sm:py-32 px-4 md:px-6 lg:px-8">
        <div className="absolute inset-0 gradient-mesh pointer-events-none" />
        <div className="relative mx-auto max-w-3xl text-center">
          <h1 className="animate-fade-up text-4xl font-bold tracking-tight text-[#0d1b4a] sm:text-5xl md:text-6xl">
            Is the store brand <span className="font-serif italic">worth it?</span>
          </h1>
          <p className="animate-fade-up delay-100 mt-6 text-lg text-gray-500 max-w-2xl mx-auto leading-relaxed">
            Look up a name-brand grocery item and see which store brands shoppers say
            are worth buying — and which to skip.
          </p>

          <div className="animate-fade-up delay-200 mt-10 max-w-xl mx-auto">
            <SearchBar popular={POPULAR_SEARCHES} />
          </div>

          <div className="animate-fade-up delay-300 mt-10 flex flex-wrap items-center justify-center gap-6 text-sm text-gray-500">
            <span>
              <span className="text-[#0d1b4a] font-semibold">
                {categories.reduce((sum, c) => sum + c.comparisonCount, 0)}
              </span>{" "}
              store brands listed
            </span>
            <span className="h-3 w-px bg-gray-200" aria-hidden="true" />
            <Link
              href="/submit"
              className="text-[#0d1b4a] hover:text-[#1e3a7a] font-medium transition-colors"
            >
              Add an item &rarr;
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 md:px-6 lg:px-8 pb-24 space-y-24">
        {hubs.mostRated.length > 0 && (
          <HubGrid id="most-rated-heading" title="Most Rated" hubs={hubs.mostRated} />
        )}
        {hubs.recent.length > 0 && (
          <HubGrid id="recent-items-heading" title="Recently Added" hubs={hubs.recent} />
        )}

        <CategoryGrid categories={categories} />

        <TrendingSection
          comparisons={pharmacy}
          title="Pharmacy: FDA-Verified Generics"
          viewAllHref={`/categories/${PHARMA_CATEGORY_SLUGS[0]}`}
          limit={3}
        />

        <RecentActivity evidence={recentEvidence} comparisons={recentComparisons} />
      </div>
    </div>
  );
}
```

If `tsc` or `eslint` reports `ProductCard` as an unused import, remove that import.

- [ ] **Step 6: Run the tests and lint**

Run: `npx vitest run src/app/__tests__/page.test.tsx src/components/home` → PASS.
Run: `npx eslint src/app/page.tsx --max-warnings=0` → no output.

- [ ] **Step 7: Commit**

```bash
git add src/lib/popular-searches.ts src/lib/__tests__/popular-searches.test.ts src/components/home/TrendingSection.tsx src/app/page.tsx src/app/__tests__/page.test.tsx
git commit -m "feat(home): grocery-first homepage with brand item hubs; pharmacy secondary"
```

---


### Task 18: Category page — hubs plus standalone comparisons

**Files:**
- Modify: `src/app/categories/[slug]/page.tsx`
- Test: `src/app/categories/[slug]/__tests__/page.test.tsx` (new)

- [ ] **Step 1: Write the failing test**

```tsx
import { render } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeCategory, makeComparison } from "@/test/fixtures";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/categories/grocery",
  useSearchParams: () => new URLSearchParams(),
}));

import CategoryPage from "../page";

const render_ = async (searchParams: Record<string, string> = {}) =>
  render(
    await CategoryPage({
      params: Promise.resolve({ slug: "grocery" }),
      searchParams: Promise.resolve(searchParams),
    })
  );

describe("CategoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.category.findUnique.mockResolvedValue({
      ...makeCategory(),
      _count: { comparisons: 1 },
    } as never);
    prismaMock.productComparison.findMany.mockResolvedValue([] as never);
    prismaMock.productComparison.count.mockResolvedValue(0);
    prismaMock.brandItem.findMany.mockResolvedValue([
      {
        ...makeBrandItem(),
        category: { icon: "🛒" },
        alternatives: [{ ...makeComparison({ id: "a1" }), votes: [] }],
      },
    ] as never);
  });

  it("lists brand item hubs for the category", async () => {
    const { container } = await render_();
    expect(container.querySelector('a[href="/item/general-mills-cheerios"]')).not.toBeNull();
    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ categoryId: "cat-1" }) })
    );
  });

  it("lists only comparisons that are not already inside a hub", async () => {
    await render_();
    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ brandItemId: null }) })
    );
  });

  it("shows hubs on the first page only", async () => {
    await render_({ page: "2" });
    expect(prismaMock.brandItem.findMany).not.toHaveBeenCalled();
  });

  it("does not show the empty state when the category has hubs", async () => {
    const { container } = await render_();
    expect(container.textContent).not.toMatch(/does not have any comparisons yet/i);
  });
});
```

If `CategoryFilter` needs a `next/navigation` export not listed in the mock above, read `src/components/category/CategoryFilter.tsx` and add that export to the mock.

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run "src/app/categories/[slug]/__tests__/page.test.tsx"` → FAIL.

- [ ] **Step 3: Edit `src/app/categories/[slug]/page.tsx`**

(a) Add imports after the `EmptyState` import:

```tsx
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { getHubCards } from "@/lib/hub-queries";
```

(b) In `getComparisons`, change the `where` object to:

```ts
    const where = {
      categoryId,
      status: "APPROVED" as const,
      // Grocery alternatives are listed through their hub card instead.
      brandItemId: null,
      ...(verdict ? { verdict: verdict as "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" | "MIXED" | "PENDING" } : {}),
    };
```

(c) In `CategoryPage`, directly after the `const { comparisons, total } = await getComparisons(...)` call, add:

```ts
  // Hubs are few per category, so they are not paginated: page 1 shows them all.
  const hubs = page === 1 ? await getHubCards({ categoryId: category.id }, 120) : [];
```

(d) Directly before the `{/* Comparisons grid */}` comment, add:

```tsx
        {hubs.length > 0 && (
          <section aria-labelledby="brand-items-heading" className="mb-12">
            <h2 id="brand-items-heading" className="mb-4 text-lg font-semibold text-gray-900">
              Name-brand items
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {hubs.map((hub) => (
                <BrandItemCard key={hub.slug} {...hub} />
              ))}
            </div>
          </section>
        )}
```

(e) Change the grid condition `{comparisons.length === 0 ? (` to `{comparisons.length === 0 && hubs.length === 0 ? (`, and change the `) : (` that opens the comparisons grid `<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">` to `) : comparisons.length === 0 ? null : (`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/categories/[slug]/__tests__/page.test.tsx"` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add "src/app/categories/[slug]"
git commit -m "feat(categories): list brand item hubs; keep standalone comparisons below"
```

---

### Task 19: Top Rated — most-rated store brands, then verified generics

**Files:**
- Rewrite: `src/app/top-rated/page.tsx`
- Modify: `src/app/top-rated/__tests__/page.test.tsx`

- [ ] **Step 1: Update the tests**

In `src/app/top-rated/__tests__/page.test.tsx`:

- In `beforeEach`, add: `prismaMock.brandItem.findMany.mockResolvedValue([] as never);`
- Add `import { makeBrandItem, makeComparison } from "@/test/fixtures";` after the `prismaMock` import.
- Delete the test `"describes itself by evidence rather than by ratings"` and add:

```ts
  it("ranks store brands by real ratings and leaves out unrated ones", async () => {
    const hub = (slug: string, votes: number) => ({
      ...makeBrandItem({ slug }),
      category: { icon: "🛒" },
      alternatives: [
        {
          ...makeComparison({ id: `${slug}-a` }),
          votes: Array.from({ length: votes }, () => ({ value: "SAME_QUALITY" })),
        },
      ],
    });
    prismaMock.brandItem.findMany.mockResolvedValue([hub("unrated", 0), hub("rated", 2)] as never);

    const { container } = render(await TopRatedPage());

    expect(screen.getByRole("heading", { name: /most-rated store brands/i })).toBeInTheDocument();
    expect(container.querySelector('a[href="/item/rated"]')).not.toBeNull();
    expect(container.querySelector('a[href="/item/unrated"]')).toBeNull();
  });

  it("says plainly when nobody has rated anything yet", async () => {
    const { container } = render(await TopRatedPage());
    expect(container.textContent ?? "").toMatch(/no ratings yet/i);
  });

  it("keeps a verified generics section", async () => {
    render(await TopRatedPage());
    expect(screen.getByRole("heading", { name: /verified generics/i })).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run src/app/top-rated/__tests__/page.test.tsx` → FAIL on the new tests.

- [ ] **Step 3: Replace `src/app/top-rated/page.tsx`**

```tsx
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { ProductCard } from "@/components/comparison/ProductCard";
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { getHubCards } from "@/lib/hub-queries";

export const revalidate = 120;

export const metadata: Metadata = {
  title: "Top Rated — GenericOrNot",
  description:
    "The store brands shoppers have rated most, and the generics whose equivalence is backed by a source you can check.",
};

async function getMostRated() {
  // Ranked by live Vote rows (summarizeHub tallies them); unrated hubs are left out.
  const hubs = await getHubCards({}, 120);
  return hubs
    .filter((h) => h.totalVotes > 0)
    .sort((a, b) => b.totalVotes - a.totalVotes)
    .slice(0, 12);
}

async function getVerified() {
  try {
    const rows = await prisma.productComparison.findMany({
      // Only pages where we can actually show the evidence.
      where: {
        status: "APPROVED",
        equivalenceBasis: { not: "UNVERIFIED" },
      },
      // EquivalenceBasis is declared strongest-first in schema.prisma, and
      // Postgres orders enums by declaration order — so ascending is
      // strongest-evidence-first. That declaration order is load-bearing.
      orderBy: { equivalenceBasis: "asc" },
      take: 24,
      include: { category: true },
    });
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      genericProductName: r.genericProductName,
      genericBrand: r.genericBrand,
      genericStore: r.genericStore,
      genericPrice: r.genericPrice ? Number(r.genericPrice) : null,
      nameBrandProductName: r.nameBrandProductName,
      nameBrand: r.nameBrand,
      nameBrandPrice: r.nameBrandPrice ? Number(r.nameBrandPrice) : null,
      verdict: r.verdict,
      totalVotes: r.totalVotes,
      category: r.category ? { name: r.category.name, icon: r.category.icon } : undefined,
    }));
  } catch {
    return [];
  }
}

export default async function TopRatedPage() {
  const [mostRated, verified] = await Promise.all([getMostRated(), getVerified()]);

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 md:px-6 lg:px-8 py-12 space-y-16">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Top Rated</h1>
          <p className="mt-2 text-gray-500 text-sm">
            Store brands with the most shopper ratings, and generics whose equivalence is
            backed by a source.
          </p>
        </div>

        <section aria-labelledby="most-rated-heading">
          <h2 id="most-rated-heading" className="mb-6 text-xl font-semibold text-gray-900">
            Most-rated store brands
          </h2>
          {mostRated.length === 0 ? (
            <div className="glass rounded-2xl p-12 text-center">
              <EmptyState
                icon="🛒"
                title="No ratings yet"
                description="Store brands appear here once shoppers rate them. Pick an item and tell us if its store brand is worth it."
                action={{ label: "Browse categories", href: "/categories" }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {mostRated.map((hub) => (
                <BrandItemCard key={hub.slug} {...hub} />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="verified-heading">
          <h2 id="verified-heading" className="mb-6 text-xl font-semibold text-gray-900">
            Verified generics
          </h2>
          {verified.length === 0 ? (
            <div className="glass rounded-2xl p-12 text-center">
              <EmptyState
                icon="📦"
                title="Nothing verified yet"
                description="Comparisons appear here once their equivalence is backed by a source."
                action={{ label: "Add an item", href: "/submit" }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {verified.map((comparison) => (
                <ProductCard key={comparison.id} {...comparison} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/top-rated/__tests__/page.test.tsx` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add src/app/top-rated
git commit -m "feat(top-rated): most-rated store brands from real votes, then verified generics"
```

---

### Task 20: Search — one card per brand item

**Files:**
- Modify: `src/lib/search.ts`, `src/lib/__tests__/search.test.ts`
- Modify: `src/app/search/page.tsx`, `src/app/search/__tests__/page.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append inside `describe("searchComparisons", ...)` in `src/lib/__tests__/search.test.ts`:

```ts
  it("marks results that belong to an approved brand item hub", async () => {
    prismaMock.productComparison.findMany.mockResolvedValue([
      {
        ...mockComparison,
        brandItem: { slug: "kelloggs-frosted-flakes", name: "Frosted Flakes", brand: "Kellogg's", status: "APPROVED" },
      },
    ] as never);
    prismaMock.productComparison.count.mockResolvedValue(1);

    const result = await searchComparisons("cereal");

    expect(result.results[0]).toMatchObject({
      brandItemSlug: "kelloggs-frosted-flakes",
      brandItemName: "Frosted Flakes",
      brandItemBrand: "Kellogg's",
    });
  });

  it("ignores a hub that is not approved", async () => {
    prismaMock.productComparison.findMany.mockResolvedValue([
      { ...mockComparison, brandItem: { slug: "x", name: "X", brand: "Y", status: "PENDING" } },
    ] as never);
    prismaMock.productComparison.count.mockResolvedValue(1);

    const result = await searchComparisons("cereal");

    expect(result.results[0].brandItemSlug).toBeNull();
  });
```

In `src/app/search/__tests__/page.test.tsx`:

- In the existing test `"shows result count when results are found"`, add these three properties to the result object, next to `genericPrice: null,`:

```ts
          brandItemSlug: null,
          brandItemName: null,
          brandItemBrand: null,
```

- Append before the final `});`:

```tsx
  it("collapses store brands of the same item into one hub card", async () => {
    const { searchComparisons } = await import("@/lib/search");
    const row = (id: string) => ({
      ...makeComparison({ id, slug: `pair-${id}` }),
      genericPrice: 2,
      nameBrandPrice: 4,
      category: { id: "cat-1", name: "Grocery", slug: "grocery", icon: "🛒", comparisonCount: 2 },
      brandItemSlug: "kelloggs-frosted-flakes",
      brandItemName: "Frosted Flakes",
      brandItemBrand: "Kellogg's",
    });
    vi.mocked(searchComparisons).mockResolvedValueOnce({
      results: [row("1"), row("2")],
      total: 2,
      page: 1,
      totalPages: 1,
    });

    const { container } = render(
      await SearchPage({ searchParams: Promise.resolve({ q: "frosted flakes" }) })
    );

    expect(container.querySelectorAll('a[href="/item/kelloggs-frosted-flakes"]')).toHaveLength(1);
    expect(container.querySelector('a[href="/compare/pair-1"]')).toBeNull();
  });
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run src/lib/__tests__/search.test.ts src/app/search` → FAIL.

- [ ] **Step 3: Edit `src/lib/search.ts`**

(a) In the `$queryRawUnsafe<Array<{ ... }>>` row type in `searchWithVector`, add after `categoryIcon: string | null;`:

```ts
    brandItemSlug: string | null;
    brandItemName: string | null;
    brandItemBrand: string | null;
```

(b) In that query's `SELECT`, after the line `c.name as "categoryName", c.icon as "categoryIcon",` add:

```sql
      bi.slug as "brandItemSlug", bi.name as "brandItemName", bi.brand as "brandItemBrand",
```

and after `LEFT JOIN "Category" c ON pc."categoryId" = c.id` add:

```sql
    LEFT JOIN "BrandItem" bi ON pc."brandItemId" = bi.id AND bi.status = 'APPROVED'
```

(c) In `searchWithContains`, change `include: { category: true },` to:

```ts
      include: {
        category: true,
        brandItem: { select: { slug: true, name: true, brand: true, status: true } },
      },
```

and change its `return { results: comparisons, ... }` to:

```ts
  return {
    results: comparisons.map(({ brandItem, ...c }) => {
      // Only an approved hub is a destination; otherwise show the pair.
      const hub = brandItem?.status === "APPROVED" ? brandItem : null;
      return {
        ...c,
        genericPrice: c.genericPrice != null ? Number(c.genericPrice) : null,
        nameBrandPrice: c.nameBrandPrice != null ? Number(c.nameBrandPrice) : null,
        brandItemSlug: hub?.slug ?? null,
        brandItemName: hub?.name ?? null,
        brandItemBrand: hub?.brand ?? null,
      };
    }),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
```

- [ ] **Step 4: Edit `src/app/search/page.tsx`**

(a) Add imports:

```tsx
import { BrandItemCard } from "@/components/hub/BrandItemCard";
import { collapseToHubs } from "@/lib/hub";
```

(b) After the `try { ... } catch { /* DB not available */ }` block, add:

```tsx
  // Search ranks individual pairs; a shopper wants one card per brand item.
  const entries = collapseToHubs(
    results.map((r) => ({
      ...r,
      genericPrice: r.genericPrice != null ? Number(r.genericPrice) : null,
      nameBrandPrice: r.nameBrandPrice != null ? Number(r.nameBrandPrice) : null,
    }))
  );
```

(c) Replace the `{results.map((comparison) => ( <ProductCard ... /> ))}` block inside the results grid with:

```tsx
          {entries.map((entry) =>
            entry.kind === "hub" ? (
              <BrandItemCard
                key={`hub-${entry.slug}`}
                slug={entry.slug}
                name={entry.name}
                brand={entry.brand}
                categoryIcon={entry.categoryIcon}
                alternativeCount={entry.alternativeCount}
                bestSavings={entry.bestSavings}
              />
            ) : (
              <ProductCard
                key={entry.row.id}
                slug={entry.row.slug}
                genericProductName={entry.row.genericProductName}
                genericBrand={entry.row.genericBrand}
                genericStore={entry.row.genericStore}
                genericPrice={entry.row.genericPrice}
                nameBrandProductName={entry.row.nameBrandProductName}
                nameBrand={entry.row.nameBrand}
                nameBrandPrice={entry.row.nameBrandPrice}
                verdict={entry.row.verdict}
                totalVotes={entry.row.totalVotes}
                category={
                  entry.row.category
                    ? { name: entry.row.category.name, icon: entry.row.category.icon }
                    : undefined
                }
              />
            )
          )}
```

(d) In the no-results suggestions, change `&ldquo;ibuprofen&rdquo;, &ldquo;ketchup&rdquo;` to `&ldquo;ketchup&rdquo;, &ldquo;coffee&rdquo;` and `&ldquo;Tylenol&rdquo;, &ldquo;Heinz&rdquo;` to `&ldquo;Heinz&rdquo;, &ldquo;Starbucks&rdquo;`. Change the link text `Be the first to add this comparison` to `Be the first to add this item`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/__tests__/search.test.ts src/app/search` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/search.ts src/lib/__tests__/search.test.ts src/app/search
git commit -m "feat(search): collapse store brands of one item into a hub card"
```

---

### Task 21: Sitemap — hubs and voted pairs

**Files:**
- Rewrite: `src/app/sitemap.ts`
- Modify: `src/app/__tests__/sitemap.test.ts`

- [ ] **Step 1: Update the tests**

In `src/app/__tests__/sitemap.test.ts`:

- In `beforeEach`, add: `prismaMock.brandItem.findMany.mockResolvedValue([] as never);`
- Replace the test `"submits only comparisons with a sourced equivalence basis"` with:

```ts
  // A page with neither a sourced answer nor five real ratings has nothing to
  // offer a searcher; it stays out so crawl budget goes to pages that do.
  it("submits comparisons with a sourced basis or five real votes", async () => {
    await sitemap();

    expect(prismaMock.productComparison.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "APPROVED",
          OR: [{ equivalenceBasis: { not: "UNVERIFIED" } }, { totalVotes: { gte: 5 } }],
        },
      })
    );
  });

  it("submits approved hubs that list at least one store brand", async () => {
    prismaMock.brandItem.findMany.mockResolvedValue([
      { slug: "general-mills-cheerios", updatedAt: new Date("2026-10-01") },
    ] as never);

    const routes = await sitemap();

    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "APPROVED", alternatives: { some: { status: "APPROVED" } } },
      })
    );
    expect(routes.map((r) => r.url)).toContain("https://genericornot.com/item/general-mills-cheerios");
  });
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run src/app/__tests__/sitemap.test.ts` → FAIL.

- [ ] **Step 3: Replace `src/app/sitemap.ts`**

```ts
import { MetadataRoute } from "next";
import { prisma } from "@/lib/db";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const BASE_URL = "https://genericornot.com";

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    { url: `${BASE_URL}/search`, lastModified: new Date(), changeFrequency: "daily", priority: 0.5 },
  ];

  try {
    const [comparisons, categories, hubs] = await Promise.all([
      // Only pages that answer something: a sourced basis, or five real
      // ratings. totalVotes is a stored counter, which CLAUDE.md allows for
      // filtering; the vote route keeps it in step with Vote rows.
      prisma.productComparison.findMany({
        where: {
          status: "APPROVED",
          OR: [{ equivalenceBasis: { not: "UNVERIFIED" } }, { totalVotes: { gte: 5 } }],
        },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.category.findMany({
        where: { comparisons: { some: { status: "APPROVED" } } },
        select: { slug: true },
      }),
      // A hub with at least one store brand already carries prices and stores.
      prisma.brandItem.findMany({
        where: { status: "APPROVED", alternatives: { some: { status: "APPROVED" } } },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    const hubRoutes: MetadataRoute.Sitemap = hubs.map((h) => ({
      url: `${BASE_URL}/item/${h.slug}`,
      lastModified: h.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    }));

    const comparisonRoutes: MetadataRoute.Sitemap = comparisons.map((c) => ({
      url: `${BASE_URL}/compare/${c.slug}`,
      lastModified: c.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));

    const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
      url: `${BASE_URL}/categories/${cat.slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

    return [...staticRoutes, ...hubRoutes, ...comparisonRoutes, ...categoryRoutes];
  } catch {
    // Return static routes only when DB is unavailable
    return staticRoutes;
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/__tests__/sitemap.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/sitemap.ts src/app/__tests__/sitemap.test.ts
git commit -m "feat(seo): sitemap lists brand item hubs and pairs with five real votes"
```

---

### Task 22: Navbar — "Add an item" and "Pharmacy"

**Files:**
- Modify: `src/components/layout/Navbar.tsx`, `src/components/layout/__tests__/Navbar.test.tsx`

- [ ] **Step 1: Update the test**

In `src/components/layout/__tests__/Navbar.test.tsx`, replace the `it.each([...])` rows with:

```ts
  it.each([
    ["Categories", "/categories"],
    ["Top Rated", "/top-rated"],
    ["New", "/new"],
    ["Pharmacy", "/categories/health-otc"],
    ["About", "/about"],
    ["Add an item", "/submit"],
  ])("links %s to %s", (label, href) => {
```

Run: `npx vitest run src/components/layout/__tests__/Navbar.test.tsx` → FAIL.

- [ ] **Step 2: Edit `src/components/layout/Navbar.tsx`**

Replace the `NAV_LINKS` array with:

```ts
const NAV_LINKS = [
  { label: "Categories", href: "/categories" },
  { label: "Top Rated", href: "/top-rated" },
  { label: "New", href: "/new" },
  { label: "Pharmacy", href: "/categories/health-otc" },
  { label: "About", href: "/about" },
  { label: "Add an item", href: "/submit" },
];
```

- [ ] **Step 3: Run the tests**

Run: `npx vitest run src/components/layout` → PASS.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/Navbar.tsx src/components/layout/__tests__/Navbar.test.tsx
git commit -m "feat(nav): 'Add an item' and a Pharmacy link"
```

---

### Task 23: Brand items API

**Files:**
- Create: `src/app/api/brand-items/route.ts`
- Test: `src/app/api/brand-items/__tests__/route.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { prismaMock } from "@/test/mock-prisma";
import { makeBrandItem, makeSession } from "@/test/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/rate-limit", () => ({
  submissionLimiter: { check: vi.fn(() => ({ success: true, remaining: 4, resetAt: new Date() })) },
}));

import { getServerSession } from "next-auth";
const mockSession = vi.mocked(getServerSession);

import { GET, POST } from "../route";

const get = (qs: string) => new NextRequest(`http://localhost/api/brand-items?${qs}`);
const post = (body: unknown) =>
  new NextRequest("http://localhost/api/brand-items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const valid = { name: "General Mills Cheerios", brand: "General Mills", size: "18 oz", categoryId: "cat-1" };

describe("GET /api/brand-items", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns nothing for a query under two characters, without querying", async () => {
    mockSession.mockResolvedValue(null);
    const body = await (await GET(get("q=c"))).json();
    expect(body).toEqual({ brandItems: [] });
    expect(prismaMock.brandItem.findMany).not.toHaveBeenCalled();
  });

  it("searches approved items for a signed-out reader", async () => {
    mockSession.mockResolvedValue(null);
    prismaMock.brandItem.findMany.mockResolvedValue([makeBrandItem()] as never);

    const body = await (await GET(get("q=cheer"))).json();

    expect(body.brandItems).toHaveLength(1);
    const args = prismaMock.brandItem.findMany.mock.calls[0][0];
    expect(JSON.stringify(args?.where)).toContain('"status":"APPROVED"');
    expect(JSON.stringify(args?.where)).not.toContain("PENDING");
  });

  it("also finds the signed-in user's own pending items", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);

    await GET(get("q=cheer"));

    const where = JSON.stringify(prismaMock.brandItem.findMany.mock.calls[0][0]?.where);
    expect(where).toContain('"submittedById":"user-1"');
  });

  it("fetches one item by slug, or 404", async () => {
    mockSession.mockResolvedValue(null);
    prismaMock.brandItem.findFirst.mockResolvedValueOnce(makeBrandItem() as never);
    expect((await GET(get("slug=general-mills-cheerios"))).status).toBe(200);

    prismaMock.brandItem.findFirst.mockResolvedValueOnce(null);
    expect((await GET(get("slug=nope"))).status).toBe(404);
  });
});

describe("POST /api/brand-items", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.category.findUnique.mockResolvedValue({ slug: "grocery" } as never);
    prismaMock.brandItem.findMany.mockResolvedValue([] as never);
    prismaMock.brandItem.findFirst.mockResolvedValue(null);
  });

  it("requires sign-in", async () => {
    mockSession.mockResolvedValue(null);
    expect((await POST(post(valid))).status).toBe(401);
  });

  it("validates required fields", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    const res = await POST(post({ brand: "General Mills" }));
    expect(res.status).toBe(400);
    expect((await res.json()).errors).toHaveProperty("name");
  });

  it("refuses the pharma category", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.category.findUnique.mockResolvedValue({ slug: "health-otc" } as never);
    const res = await POST(post(valid));
    expect(res.status).toBe(400);
    expect(prismaMock.brandItem.create).not.toHaveBeenCalled();
  });

  it("returns the existing item instead of creating a duplicate", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.findMany.mockResolvedValue([makeBrandItem()] as never);

    const res = await POST(post({ ...valid, name: "cheerios" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ duplicate: true, brandItem: { slug: "general-mills-cheerios" } });
    expect(prismaMock.brandItem.create).not.toHaveBeenCalled();
  });

  it("creates a pending item with the brand stripped from the name", async () => {
    mockSession.mockResolvedValue(makeSession() as never);
    prismaMock.brandItem.create.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);

    const res = await POST(post(valid));

    expect(res.status).toBe(201);
    expect(prismaMock.brandItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Cheerios",
          brand: "General Mills",
          size: "18 oz",
          slug: "general-mills-cheerios",
          status: "PENDING",
          submittedById: "user-1",
        }),
      })
    );
  });

  it("approves an admin's item immediately", async () => {
    mockSession.mockResolvedValue(makeSession({ role: "ADMIN" }) as never);
    prismaMock.brandItem.create.mockResolvedValue(makeBrandItem() as never);

    await POST(post(valid));

    expect(prismaMock.brandItem.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) })
    );
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/app/api/brand-items` → FAIL (route missing).

- [ ] **Step 3: Create `src/app/api/brand-items/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { submissionLimiter } from "@/lib/rate-limit";
import { generateUniqueBrandItemSlug } from "@/lib/slug";
import { brandItemKey, stripBrandPrefix } from "@/lib/brand-items";
import { PHARMA_CATEGORY_SLUGS } from "@/lib/integrity";

const MAX_LEN = 120;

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

  const q = (searchParams.get("q") ?? "").trim();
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

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rateLimit = submissionLimiter.check(session.user.id);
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
    if (value.length > MAX_LEN) errors[field] = `Keep this under ${MAX_LEN} characters`;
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
  // tracking new items. Everyone else's wait in the approval queue.
  const isAdmin = session.user.role === "ADMIN";
  const brandItem = await prisma.brandItem.create({
    data: {
      slug: await generateUniqueBrandItemSlug(brand, cleanName),
      name: cleanName,
      brand,
      size,
      categoryId,
      status: isAdmin ? "APPROVED" : "PENDING",
      submittedById: session.user.id,
    },
    select: SELECT,
  });

  return NextResponse.json({ brandItem }, { status: 201 });
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/api/brand-items` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/brand-items
git commit -m "feat(api): search, fetch, and create brand items with duplicate detection"
```

---

### Task 24: Comparisons API — add a store brand to a hub

**Files:**
- Modify: `src/app/api/comparisons/route.ts`
- Modify: `src/app/api/comparisons/__tests__/create.test.ts`

The existing pair-only path (no `brandItemId`) keeps working unchanged, so the existing tests still pass.

- [ ] **Step 1: Write the failing tests**

In `src/app/api/comparisons/__tests__/create.test.ts`:

- Add after the `@/lib/rate-limit` mock:

```ts
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { revalidatePath } from "next/cache";
```

- Change the fixtures import to `import { makeBrandItem, makeComparison } from "@/test/fixtures";`
- Append at the end of the file:

```ts
describe("POST /api/comparisons with a brand item", () => {
  const user = { user: { id: "user-1", name: "T", email: "t@t.com", role: "USER", username: "t" }, expires: "2099-01-01" };
  const admin = { ...user, user: { ...user.user, role: "ADMIN" } };
  const body = {
    brandItemId: "bi-1",
    genericProductName: "Great Value Toasted Oats",
    genericBrand: "Great Value",
    genericStore: "Walmart",
    genericPrice: 2.5,
    // Ignored: the brand item decides these.
    nameBrand: "Wrong",
    nameBrandProductName: "Wrong",
    categoryId: "wrong",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.productComparison.findFirst.mockResolvedValue(null);
    prismaMock.productComparison.create.mockResolvedValue(makeComparison({ id: "c-new" }) as never);
  });

  it("takes the name-brand fields from the brand item", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    const res = await POST(makePostRequest(body));

    expect(res.status).toBe(201);
    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          brandItemId: "bi-1",
          nameBrand: "General Mills",
          nameBrandProductName: "General Mills Cheerios",
          categoryId: "cat-1",
          status: "PENDING",
        }),
      })
    );
  });

  it("does not need name-brand fields when a brand item is given", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);
    const minimal = {
      brandItemId: body.brandItemId,
      genericProductName: body.genericProductName,
      genericBrand: body.genericBrand,
      genericStore: body.genericStore,
    };

    expect((await POST(makePostRequest(minimal))).status).toBe(201);
  });

  it("hides someone else's pending brand item", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(
      makeBrandItem({ status: "PENDING", submittedById: "someone-else" }) as never
    );

    expect((await POST(makePostRequest(body))).status).toBe(404);
  });

  it("publishes an admin's store brand, approves its pending hub, and refreshes the hub", async () => {
    mockGetServerSession.mockResolvedValue(admin);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);

    await POST(makePostRequest(body));

    expect(prismaMock.productComparison.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) })
    );
    expect(prismaMock.brandItem.update).toHaveBeenCalledWith({
      where: { id: "bi-1" },
      data: { status: "APPROVED" },
    });
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/item/general-mills-cheerios");
  });

  it("keeps the submitter's note as community evidence", async () => {
    mockGetServerSession.mockResolvedValue(user);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem() as never);

    await POST(makePostRequest({ ...body, note: "  Tastes identical.  " }));

    expect(prismaMock.evidence.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        comparisonId: "c-new",
        userId: "user-1",
        type: "OTHER",
        content: "Tastes identical.",
        confidence: "COMMUNITY",
      }),
    });
  });
});
```

- [ ] **Step 2: Run to see failures**

Run: `npx vitest run src/app/api/comparisons/__tests__/create.test.ts` → FAIL on the new block.

- [ ] **Step 3: Edit `src/app/api/comparisons/route.ts`**

(a) Change the imports to add:

```ts
import { revalidatePath } from "next/cache";
import { brandedName } from "@/lib/seo";
```

(b) Replace the `REQUIRED_FIELDS` constant (and everything after it — the whole `POST`) with:

```ts
const GENERIC_FIELDS = ["genericProductName", "genericBrand", "genericStore"] as const;
const NAME_BRAND_FIELDS = ["nameBrandProductName", "nameBrand", "categoryId"] as const;
const MAX_NOTE = 2000;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rateLimit = submissionLimiter.check(session.user.id);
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
  const isAdmin = session.user.role === "ADMIN";

  // With a brand item, the name-brand side comes from it, not the client.
  const required = brandItemId ? GENERIC_FIELDS : [...GENERIC_FIELDS, ...NAME_BRAND_FIELDS];
  const errors: Record<string, string> = {};
  for (const field of required) {
    if (!text(data[field])) {
      errors[field] = `${field} is required`;
    }
  }

  if (Object.keys(errors).length > 0) {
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
      (brandItem.status === "APPROVED" || isAdmin || brandItem.submittedById === session.user.id);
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
      genericImageUrl: typeof data.genericImageUrl === "string" ? data.genericImageUrl : null,
      nameBrandProductName,
      nameBrand,
      nameBrandPrice: typeof data.nameBrandPrice === "number" ? data.nameBrandPrice : null,
      nameBrandImageUrl: typeof data.nameBrandImageUrl === "string" ? data.nameBrandImageUrl : null,
      categoryId,
      brandItemId: hub?.id ?? null,
      // The admin's own additions go live straight away.
      status: isAdmin ? "APPROVED" : "PENDING",
      verdict: "PENDING",
      confidenceScore: 0,
      totalVotes: 0,
      submittedById: session.user.id,
    },
  });

  const note = text(data.note).slice(0, MAX_NOTE);
  if (note) {
    await prisma.evidence.create({
      data: {
        comparisonId: comparison.id,
        userId: session.user.id,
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
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/api/comparisons` → PASS (old and new). Run: `npx tsc --noEmit` → no output.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/comparisons/route.ts src/app/api/comparisons/__tests__/create.test.ts
git commit -m "feat(api): add store brands to a hub; admin additions go live; keep notes"
```

---

### Task 25: Two-step "Add an item" form

**Files:**
- Rewrite: `src/app/submit/page.tsx`
- Create: `src/app/submit/submit-form.tsx`
- Delete: `src/app/submit/__tests__/page.test.tsx`
- Test: `src/app/submit/__tests__/submit-form.test.tsx`

- [ ] **Step 1: Write the failing tests**

Delete the old page test: `git rm src/app/submit/__tests__/page.test.tsx`

Create `src/app/submit/__tests__/submit-form.test.tsx`:

```tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { useSession } from "next-auth/react";
import { SubmitForm } from "../submit-form";

const mockUseSession = vi.mocked(useSession);

const HEINZ = {
  id: "bi-1",
  slug: "heinz-tomato-ketchup",
  name: "Tomato Ketchup",
  brand: "Heinz",
  size: null,
  categoryId: "cat-1",
  status: "APPROVED",
};

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

function mockApi(comparisonStatus = "PENDING") {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/categories")) {
      return json({ categories: [{ id: "cat-1", name: "Grocery", icon: "🛒", slug: "grocery" }] });
    }
    if (url.startsWith("/api/brand-items?slug=")) return json({ brandItem: HEINZ });
    if (url.startsWith("/api/brand-items?q=")) return json({ brandItems: [] });
    if (url === "/api/brand-items" && init?.method === "POST") return json({ brandItem: HEINZ }, 201);
    if (url === "/api/comparisons") return json({ comparison: { id: "c1", status: comparisonStatus } }, 201);
    return json({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const signedIn = () =>
  mockUseSession.mockReturnValue({
    data: { user: { id: "u1", role: "USER", username: "u" }, expires: "2099-01-01" },
    status: "authenticated",
    update: vi.fn(),
  } as never);

function fillStoreBrand() {
  fireEvent.change(screen.getByLabelText("Store brand"), { target: { value: "Great Value" } });
  fireEvent.change(screen.getByLabelText("Store-brand product name"), {
    target: { value: "Great Value Tomato Ketchup" },
  });
  fireEvent.change(screen.getByLabelText("Store"), { target: { value: "Walmart" } });
  fireEvent.change(screen.getByLabelText("Store-brand price (optional)"), { target: { value: "1.98" } });
}

describe("SubmitForm", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it("sends a signed-out visitor to sign in and back here", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    mockApi();
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);

    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
      "href",
      `/auth/signin?callbackUrl=${encodeURIComponent("/submit?brandItem=heinz-tomato-ketchup")}`
    );
  });

  it("starts at the store-brand step when opened from a hub", async () => {
    signedIn();
    mockApi();
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);

    expect(await screen.findByText("Heinz Tomato Ketchup")).toBeInTheDocument();
    expect(screen.getByLabelText("Store brand")).toBeInTheDocument();
  });

  it("creates a new brand item, then adds a store brand to it", async () => {
    signedIn();
    const fetchMock = mockApi();
    render(<SubmitForm initialBrandItemSlug={null} />);

    fireEvent.change(screen.getByLabelText("Name-brand product"), { target: { value: "Heinz Ketchup" } });
    fireEvent.click(screen.getByRole("button", { name: /can't find it/i }));
    fireEvent.change(screen.getByLabelText("Brand"), { target: { value: "Heinz" } });
    await screen.findByRole("option", { name: /grocery/i });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "cat-1" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await screen.findByLabelText("Store brand");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/brand-items",
      expect.objectContaining({ method: "POST" })
    );

    fillStoreBrand();
    fireEvent.click(screen.getByRole("button", { name: /^submit$/i }));

    expect(await screen.findByText(/submitted for review/i)).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => url === "/api/comparisons");
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      brandItemId: "bi-1",
      genericBrand: "Great Value",
      genericStore: "Walmart",
      genericPrice: 1.98,
    });
  });

  it("says an admin's addition is live and links to it", async () => {
    signedIn();
    mockApi("APPROVED");
    render(<SubmitForm initialBrandItemSlug="heinz-tomato-ketchup" />);

    await screen.findByLabelText("Store brand");
    fillStoreBrand();
    fireEvent.click(screen.getByRole("button", { name: /^submit$/i }));

    expect(await screen.findByText(/live now/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /view it/i })).toHaveAttribute("href", "/item/heinz-tomato-ketchup")
    );
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/app/submit` → FAIL (`../submit-form` missing).

- [ ] **Step 3: Replace `src/app/submit/page.tsx`**

```tsx
import type { Metadata } from "next";
import { SubmitForm } from "./submit-form";

export const metadata: Metadata = { title: "Add an item — GenericOrNot" };

interface PageProps {
  searchParams: Promise<{ brandItem?: string | string[] }>;
}

// Server wrapper so the form can be prefilled from ?brandItem= without
// useSearchParams, which would need a Suspense boundary.
export default async function SubmitPage({ searchParams }: PageProps) {
  const { brandItem } = await searchParams;
  const slug = Array.isArray(brandItem) ? brandItem[0] : brandItem;
  return <SubmitForm initialBrandItemSlug={slug ?? null} />;
}
```

- [ ] **Step 4: Create `src/app/submit/submit-form.tsx`**

```tsx
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { brandedName } from "@/lib/seo";
import { PHARMA_CATEGORY_SLUGS } from "@/lib/integrity";

interface BrandItemOption {
  id: string;
  slug: string;
  name: string;
  brand: string;
  size: string | null;
  categoryId: string;
  status: string;
}

interface Category {
  id: string;
  name: string;
  icon: string;
  slug: string;
}

const inputClasses =
  "w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-gray-900 text-sm placeholder-gray-500 focus:outline-none focus:border-[#0d1b4a]/30 focus:ring-2 focus:ring-[#0d1b4a]/10 transition-all duration-200";
const labelClasses = "block text-sm font-medium text-gray-700 mb-1";

const EMPTY_ITEM = { name: "", brand: "", size: "", categoryId: "" };
const EMPTY_VERSION = {
  genericBrand: "",
  genericProductName: "",
  genericStore: "",
  genericPrice: "",
  nameBrandPrice: "",
  note: "",
};

const price = (value: string) => (value.trim() ? Number.parseFloat(value) : null);

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1 text-xs text-red-600">{message}</p> : null;
}

export function SubmitForm({ initialBrandItemSlug }: { initialBrandItemSlug: string | null }) {
  const { status } = useSession();
  const signedIn = status === "authenticated";

  const [item, setItem] = useState<BrandItemOption | null>(null);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<BrandItemOption[]>([]);
  const [creating, setCreating] = useState(false);
  const [newItem, setNewItem] = useState(EMPTY_ITEM);
  const [categories, setCategories] = useState<Category[]>([]);
  const [version, setVersion] = useState(EMPTY_VERSION);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ live: boolean; hubSlug: string } | null>(null);

  // Opened from a hub's "Add it" link: start at the store-brand step.
  useEffect(() => {
    if (!signedIn || !initialBrandItemSlug) return;
    let cancelled = false;
    fetch(`/api/brand-items?slug=${encodeURIComponent(initialBrandItemSlug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { brandItem?: BrandItemOption } | null) => {
        if (!cancelled && data?.brandItem) setItem(data.brandItem);
      })
      .catch(() => {
        // Fall back to searching by hand.
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, initialBrandItemSlug]);

  // Type-ahead over existing brand items.
  useEffect(() => {
    if (!signedIn || item || query.trim().length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetch(`/api/brand-items?q=${encodeURIComponent(query.trim())}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { brandItems?: BrandItemOption[] } | null) => {
          if (!cancelled) setMatches(data?.brandItems ?? []);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signedIn, item, query]);

  // Categories are only needed when creating a new item. Pharma is excluded:
  // medicines come from FDA data, not from brand items.
  useEffect(() => {
    if (!creating || categories.length > 0) return;
    fetch("/api/categories")
      .then((res) => res.json())
      .then((data: { categories?: Category[] }) =>
        setCategories(
          (data.categories ?? []).filter(
            (c) => !(PHARMA_CATEGORY_SLUGS as readonly string[]).includes(c.slug)
          )
        )
      )
      .catch(() => {});
  }, [creating, categories.length]);

  if (status === "loading") {
    return (
      <div className="mx-auto max-w-2xl px-4 md:px-6 py-20 text-center">
        <p className="text-gray-500">Loading...</p>
      </div>
    );
  }

  if (!signedIn) {
    const back = initialBrandItemSlug
      ? `/submit?brandItem=${encodeURIComponent(initialBrandItemSlug)}`
      : "/submit";
    return (
      <div className="mx-auto max-w-2xl px-4 md:px-6 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Add an item</h1>
        <p className="text-gray-500">
          Sign in to add name-brand items and the store brands you&apos;ve tried.
        </p>
        <Link
          href={`/auth/signin?callbackUrl=${encodeURIComponent(back)}`}
          className="inline-flex rounded-xl bg-[#0d1b4a] px-6 py-3 text-base font-medium text-white"
        >
          Sign in to continue
        </Link>
      </div>
    );
  }

  async function createItem(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const res = await fetch("/api/brand-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newItem.name.trim(),
          brand: newItem.brand.trim(),
          size: newItem.size.trim() || null,
          categoryId: newItem.categoryId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? { form: data.error ?? "Could not create the item." });
        return;
      }
      setItem(data.brandItem);
      setCreating(false);
    } catch {
      setErrors({ form: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function submitVersion(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setBusy(true);
    setErrors({});
    try {
      const res = await fetch("/api/comparisons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandItemId: item.id,
          genericBrand: version.genericBrand.trim(),
          genericProductName: version.genericProductName.trim(),
          genericStore: version.genericStore.trim(),
          genericPrice: price(version.genericPrice),
          nameBrandPrice: price(version.nameBrandPrice),
          note: version.note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? { form: data.error ?? "Could not submit. Please try again." });
        return;
      }
      setDone({ live: data.comparison?.status === "APPROVED", hubSlug: item.slug });
    } catch {
      setErrors({ form: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 md:px-6 py-20 text-center space-y-4">
        <div className="text-4xl text-emerald-600" aria-hidden="true">
          &#10003;
        </div>
        {done.live ? (
          <>
            <h1 className="text-2xl font-bold text-gray-900">Added — it&apos;s live now</h1>
            <Link href={`/item/${done.hubSlug}`} className="font-medium text-[#0d1b4a] hover:underline">
              View it &rarr;
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-gray-900">Submitted for review</h1>
            <p className="text-gray-500">It will appear once an admin approves it. Thank you!</p>
          </>
        )}
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setVersion(EMPTY_VERSION);
              setDone(null);
            }}
          >
            Add another store brand
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 md:px-6 py-12 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Add an item</h1>
        <p className="mt-1 text-sm text-gray-500">
          Start with the name-brand product, then add the store brand you&apos;ve tried.
        </p>
      </div>

      {errors.form && (
        <div className="rounded-xl bg-red-50 p-4 text-sm text-red-600" role="alert">
          {errors.form}
        </div>
      )}

      {!item && !creating && (
        <section className="glass rounded-2xl p-6 space-y-4">
          <div>
            <label htmlFor="brand-search" className={labelClasses}>
              Name-brand product
            </label>
            <input
              id="brand-search"
              className={inputClasses}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Cheerios, Heinz Ketchup"
              autoComplete="off"
            />
          </div>
          {query.trim().length >= 2 && matches.length > 0 && (
            <ul className="space-y-2">
              {matches.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setItem(m)}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-left text-sm text-gray-700 hover:border-gray-300"
                  >
                    {brandedName(m.brand, m.name)}
                    {m.size ? ` · ${m.size}` : ""}
                    {m.status === "PENDING" ? " (awaiting review)" : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setNewItem({ ...EMPTY_ITEM, name: query.trim() });
            }}
            className="text-sm font-medium text-[#0d1b4a] hover:underline"
          >
            Can&apos;t find it? Add a new name-brand item
          </button>
        </section>
      )}

      {!item && creating && (
        <form onSubmit={createItem} className="glass rounded-2xl p-6 space-y-4" aria-label="New name-brand item">
          <div>
            <label htmlFor="new-brand" className={labelClasses}>
              Brand
            </label>
            <input
              id="new-brand"
              className={inputClasses}
              value={newItem.brand}
              onChange={(e) => setNewItem({ ...newItem, brand: e.target.value })}
              placeholder="e.g. General Mills"
            />
            <FieldError message={errors.brand} />
          </div>
          <div>
            <label htmlFor="new-name" className={labelClasses}>
              Product name
            </label>
            <input
              id="new-name"
              className={inputClasses}
              value={newItem.name}
              onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
              placeholder="e.g. Cheerios"
            />
            <FieldError message={errors.name} />
          </div>
          <div>
            <label htmlFor="new-size" className={labelClasses}>
              Size (optional)
            </label>
            <input
              id="new-size"
              className={inputClasses}
              value={newItem.size}
              onChange={(e) => setNewItem({ ...newItem, size: e.target.value })}
              placeholder="e.g. 18 oz"
            />
            <FieldError message={errors.size} />
          </div>
          <div>
            <label htmlFor="new-category" className={labelClasses}>
              Category
            </label>
            <select
              id="new-category"
              className={inputClasses}
              value={newItem.categoryId}
              onChange={(e) => setNewItem({ ...newItem, categoryId: e.target.value })}
            >
              <option value="">Choose a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
            <FieldError message={errors.categoryId} />
          </div>
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>
              Continue
            </Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Back
            </Button>
          </div>
        </form>
      )}

      {item && (
        <>
          <div className="glass rounded-2xl p-4 flex items-center justify-between gap-3">
            <p className="text-sm text-gray-700">
              For: <strong className="text-gray-900">{brandedName(item.brand, item.name)}</strong>
              {item.size ? ` · ${item.size}` : ""}
            </p>
            <button
              type="button"
              onClick={() => setItem(null)}
              className="text-sm font-medium text-[#0d1b4a] hover:underline"
            >
              Change
            </button>
          </div>

          <form onSubmit={submitVersion} className="glass rounded-2xl p-6 space-y-4" aria-label="Store-brand version">
            <div>
              <label htmlFor="gen-brand" className={labelClasses}>
                Store brand
              </label>
              <input
                id="gen-brand"
                className={inputClasses}
                value={version.genericBrand}
                onChange={(e) => setVersion({ ...version, genericBrand: e.target.value })}
                placeholder="e.g. Great Value, Kirkland Signature, No Name"
              />
              <FieldError message={errors.genericBrand} />
            </div>
            <div>
              <label htmlFor="gen-name" className={labelClasses}>
                Store-brand product name
              </label>
              <input
                id="gen-name"
                className={inputClasses}
                value={version.genericProductName}
                onChange={(e) => setVersion({ ...version, genericProductName: e.target.value })}
                placeholder="As printed on the package"
              />
              <FieldError message={errors.genericProductName} />
            </div>
            <div>
              <label htmlFor="gen-store" className={labelClasses}>
                Store
              </label>
              <input
                id="gen-store"
                className={inputClasses}
                value={version.genericStore}
                onChange={(e) => setVersion({ ...version, genericStore: e.target.value })}
                placeholder="e.g. Walmart, Costco, Loblaws"
              />
              <FieldError message={errors.genericStore} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="gen-price" className={labelClasses}>
                  Store-brand price (optional)
                </label>
                <input
                  id="gen-price"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  className={inputClasses}
                  value={version.genericPrice}
                  onChange={(e) => setVersion({ ...version, genericPrice: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="brand-price" className={labelClasses}>
                  Name-brand price (optional)
                </label>
                <input
                  id="brand-price"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  className={inputClasses}
                  value={version.nameBrandPrice}
                  onChange={(e) => setVersion({ ...version, nameBrandPrice: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label htmlFor="note" className={labelClasses}>
                Note (optional)
              </label>
              <textarea
                id="note"
                rows={3}
                className={`${inputClasses} resize-none`}
                value={version.note}
                onChange={(e) => setVersion({ ...version, note: e.target.value })}
                placeholder="What did you notice? Taste, texture, ingredients…"
              />
            </div>
            <Button type="submit" loading={busy}>
              Submit
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/app/submit` → PASS. Run: `npx tsc --noEmit` and `npx eslint src/app/submit --max-warnings=0` → no output.

If `getByRole("button", { name: /continue/i })` finds nothing because `Button` renders a spinner instead of text while loading, read `src/components/ui/Button.tsx` and assert on the button state it actually renders; do not change `Button`.

- [ ] **Step 6: Commit**

```bash
git add src/app/submit
git commit -m "feat(submit): two-step add-an-item flow — pick or create the brand item, then add a store brand"
```

---

### Task 26: Admin review of brand items

**Files:**
- Modify: `src/app/api/admin/route.ts`, `src/app/api/admin/__tests__/route.test.ts`
- Rewrite: `src/components/admin/SubmissionQueue.tsx`
- Modify: `src/components/admin/__tests__/SubmissionQueue.test.tsx`
- Modify: `src/app/admin/page.tsx`

- [ ] **Step 1: Write the failing API tests**

In `src/app/api/admin/__tests__/route.test.ts`:

- Add after the `@/lib/auth` mock:

```ts
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { revalidatePath } from "next/cache";
```

- Change the fixtures import to `import { makeBrandItem, makeComparison } from "@/test/fixtures";`
- Append at the end of the file:

```ts
describe("admin review of brand items", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerSession.mockResolvedValue(mockAdminSession);
  });

  it("lists pending brand items alongside pending comparisons", async () => {
    prismaMock.productComparison.findMany.mockResolvedValue([] as never);
    prismaMock.brandItem.findMany.mockResolvedValue([makeBrandItem({ status: "PENDING" })] as never);

    const body = await (await GET()).json();

    expect(body.brandItems).toHaveLength(1);
    expect(prismaMock.brandItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "PENDING" } })
    );
  });

  it("approves a brand item and refreshes its hub", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);
    prismaMock.brandItem.update.mockResolvedValue(makeBrandItem() as never);

    const res = await POST(makePostRequest({ action: "approve", brandItemId: "bi-1" }));

    expect(res.status).toBe(200);
    expect(prismaMock.brandItem.update).toHaveBeenCalledWith({
      where: { id: "bi-1" },
      data: { status: "APPROVED" },
    });
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/item/general-mills-cheerios");
  });

  it("rejecting a brand item rejects its pending store brands", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);
    prismaMock.brandItem.update.mockResolvedValue(makeBrandItem({ status: "REJECTED" }) as never);

    await POST(makePostRequest({ action: "reject", brandItemId: "bi-1", reason: "Duplicate" }));

    expect(prismaMock.productComparison.updateMany).toHaveBeenCalledWith({
      where: { brandItemId: "bi-1", status: "PENDING" },
      data: { status: "REJECTED", rejectionReason: "Duplicate" },
    });
  });

  it("approving a store brand also approves its pending hub", async () => {
    prismaMock.productComparison.findUnique.mockResolvedValue(
      makeComparison({ id: "comp-1", status: "PENDING", brandItemId: "bi-1" }) as never
    );
    prismaMock.productComparison.update.mockResolvedValue(makeComparison() as never);
    prismaMock.brandItem.findUnique.mockResolvedValue(makeBrandItem({ status: "PENDING" }) as never);

    await POST(makePostRequest({ action: "approve", comparisonId: "comp-1" }));

    expect(prismaMock.brandItem.update).toHaveBeenCalledWith({
      where: { id: "bi-1" },
      data: { status: "APPROVED" },
    });
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/item/general-mills-cheerios");
  });

  it("returns 404 for an unknown brand item", async () => {
    prismaMock.brandItem.findUnique.mockResolvedValue(null);
    const res = await POST(makePostRequest({ action: "approve", brandItemId: "nope" }));
    expect(res.status).toBe(404);
  });
});
```

Run: `npx vitest run src/app/api/admin` → FAIL on the new block.

- [ ] **Step 2: Replace `src/app/api/admin/route.ts`**

```ts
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
```

Run: `npx vitest run src/app/api/admin` → PASS.

- [ ] **Step 3: Add queue component tests**

Append to `src/components/admin/__tests__/SubmissionQueue.test.tsx`, before the final `});`:

```tsx
  it("lists new brand items and approves them by brandItemId", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ brandItem: { id: "bi-1" } }) })
    );
    render(
      <SubmissionQueue
        initialComparisons={[]}
        initialBrandItems={[
          {
            id: "bi-1",
            name: "Cheerios",
            brand: "General Mills",
            size: "18 oz",
            createdAt: "2026-10-01T00:00:00.000Z",
            category: { name: "Grocery", icon: "🛒" },
            submittedBy: { name: "Alice", username: "alice-1" },
          },
        ]}
      />
    );

    expect(screen.getByText("General Mills Cheerios")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /approve/i }));

    await waitFor(() => expect(screen.queryByText("General Mills Cheerios")).not.toBeInTheDocument());
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "/api/admin",
      expect.objectContaining({ body: JSON.stringify({ action: "approve", brandItemId: "bi-1" }) })
    );
  });

  it("names the brand item a store brand belongs to", () => {
    render(
      <SubmissionQueue
        initialComparisons={[
          {
            ...MOCK_COMPARISONS[0],
            brandItem: { id: "bi-1", name: "Advil", brand: "Advil", status: "APPROVED" },
          },
        ]}
      />
    );
    expect(screen.getByText(/for: advil/i)).toBeInTheDocument();
  });
```

Run: `npx vitest run src/components/admin` → FAIL on the new tests.

- [ ] **Step 4: Replace `src/components/admin/SubmissionQueue.tsx`**

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { brandedName } from "@/lib/seo";

interface Comparison {
  id: string;
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  nameBrandProductName: string;
  nameBrand: string;
  createdAt: string | Date;
  category: { name: string; icon: string } | null;
  submittedBy: { name: string; username: string } | null;
  brandItem?: { id: string; name: string; brand: string; status: string } | null;
}

interface BrandItemSubmission {
  id: string;
  name: string;
  brand: string;
  size: string | null;
  createdAt: string | Date;
  category: { name: string; icon: string } | null;
  submittedBy: { name: string; username: string } | null;
}

interface SubmissionQueueProps {
  initialComparisons: Comparison[];
  initialBrandItems?: BrandItemSubmission[];
}

type Kind = "comparison" | "brandItem";

function formatDate(date: string | Date) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(date)
  );
}

export function SubmissionQueue({ initialComparisons, initialBrandItems = [] }: SubmissionQueueProps) {
  const [comparisons, setComparisons] = useState<Comparison[]>(initialComparisons);
  const [brandItems, setBrandItems] = useState<BrandItemSubmission[]>(initialBrandItems);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [processing, setProcessing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function review(kind: Kind, id: string, action: "approve" | "reject") {
    const key = `${kind}:${id}`;
    setProcessing(key);
    setError(null);
    const target = kind === "comparison" ? { comparisonId: id } : { brandItemId: id };
    const body =
      action === "approve"
        ? { action, ...target }
        : { action, ...target, reason: rejectReason[key] ?? "" };
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? `Failed to ${action}`);
        return;
      }
      if (kind === "comparison") {
        const approvedHub = comparisons.find((c) => c.id === id)?.brandItem?.id;
        setComparisons((prev) => prev.filter((c) => c.id !== id));
        // Approving a store brand approves its pending hub server-side.
        if (action === "approve" && approvedHub) {
          setBrandItems((prev) => prev.filter((b) => b.id !== approvedHub));
        }
      } else {
        setBrandItems((prev) => prev.filter((b) => b.id !== id));
        // Rejecting a hub rejects its pending store brands server-side.
        if (action === "reject") {
          setComparisons((prev) => prev.filter((c) => c.brandItem?.id !== id));
        }
      }
      setRejecting(null);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setProcessing(null);
    }
  }

  // Plain render helpers, not nested components: a component defined inside
  // another remounts on every render and trips the react-hooks lint rules.
  function renderActions(kind: Kind, id: string) {
    const key = `${kind}:${id}`;
    return (
      <>
        {rejecting === key && (
          <div>
            <label htmlFor={`reject-reason-${key}`} className="block text-xs text-gray-500 mb-1">
              Rejection reason (optional)
            </label>
            <textarea
              id={`reject-reason-${key}`}
              value={rejectReason[key] ?? ""}
              onChange={(e) => setRejectReason((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder="Why is this being rejected?"
              rows={2}
              className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-gray-900 text-sm placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 resize-none"
            />
          </div>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="primary"
            size="sm"
            loading={processing === key}
            onClick={() => review(kind, id, "approve")}
            disabled={processing !== null}
          >
            Approve
          </Button>
          {rejecting === key ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                loading={processing === key}
                onClick={() => review(kind, id, "reject")}
                disabled={processing !== null}
              >
                Confirm Reject
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setRejecting(null)} disabled={processing !== null}>
                Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRejecting(key)}
              disabled={processing !== null}
              className="text-red-600 hover:text-red-700 border-red-200"
            >
              Reject
            </Button>
          )}
        </div>
      </>
    );
  }

  function renderMeta(item: {
    category: { name: string; icon: string } | null;
    submittedBy: { name: string; username: string } | null;
    createdAt: string | Date;
  }) {
    return (
      <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-gray-500">
        {item.category && (
          <span>
            {item.category.icon} {item.category.name}
          </span>
        )}
        <span>&middot;</span>
        <span>
          Submitted by{" "}
          {item.submittedBy ? `${item.submittedBy.name} (@${item.submittedBy.username})` : "anonymous"}
        </span>
        <span>&middot;</span>
        <span>{formatDate(item.createdAt)}</span>
      </div>
    );
  }

  if (comparisons.length === 0 && brandItems.length === 0) {
    return (
      <div className="glass rounded-2xl p-10 text-center">
        <div className="text-4xl mb-3 opacity-40">&#10003;</div>
        <p className="text-gray-700 font-medium">All caught up!</p>
        <p className="text-gray-500 text-sm mt-1">No pending submissions to review.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {error && <div className="bg-red-50 rounded-xl p-4 text-red-600 text-sm">{error}</div>}

      {brandItems.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">New name-brand items</h3>
          {brandItems.map((item) => (
            <div key={item.id} className="glass rounded-2xl p-5 space-y-4" data-testid="brand-item-submission">
              <div>
                <h4 className="text-gray-900 font-semibold text-sm">{brandedName(item.brand, item.name)}</h4>
                {item.size && <p className="text-xs text-gray-500">{item.size}</p>}
                {renderMeta(item)}
              </div>
              {renderActions("brandItem", item.id)}
            </div>
          ))}
        </section>
      )}

      {comparisons.length > 0 && (
        <section className="space-y-4">
          {brandItems.length > 0 && (
            <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Store brands</h3>
          )}
          {comparisons.map((comp) => (
            <div key={comp.id} className="glass rounded-2xl p-5 space-y-4" data-testid="submission-item">
              <div>
                <h4 className="text-gray-900 font-semibold text-sm">
                  {comp.genericProductName} vs {comp.nameBrandProductName}
                </h4>
                <p className="mt-1 text-xs text-gray-500">
                  {comp.genericBrand} ({comp.genericStore}) vs {comp.nameBrand}
                </p>
                {comp.brandItem && (
                  <p className="mt-1 text-xs text-gray-600">
                    For: {brandedName(comp.brandItem.brand, comp.brandItem.name)}
                    {comp.brandItem.status === "PENDING" ? " (new item — approving this approves it too)" : ""}
                  </p>
                )}
                {renderMeta(comp)}
              </div>
              {renderActions("comparison", comp.id)}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
```

Run: `npx vitest run src/components/admin` → PASS. If an existing test looks up the item title by `role: "heading"` at a specific level, the change from `h3` to `h4` is the cause — keep `h4` and update that assertion's `level`.

- [ ] **Step 5: Update `src/app/admin/page.tsx`**

(a) Replace `getPendingComparisons` with:

```tsx
async function getPending() {
  try {
    return await Promise.all([
      prisma.productComparison.findMany({
        where: { status: "PENDING" },
        include: {
          submittedBy: { select: { name: true, username: true } },
          category: { select: { name: true, icon: true } },
          brandItem: { select: { id: true, name: true, brand: true, status: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.brandItem.findMany({
        where: { status: "PENDING" },
        include: {
          submittedBy: { select: { name: true, username: true } },
          category: { select: { name: true, icon: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);
  } catch {
    return [[], []] as const;
  }
}
```

(b) In `AdminPage`, replace `const pending = await getPendingComparisons();` with `const [pending, pendingItems] = await getPending();`. Add `brandItem: c.brandItem ?? null,` to the object built in `pending.map(...)`, and after that map add:

```tsx
  const brandItems = pendingItems.map((b) => ({
    id: b.id,
    name: b.name,
    brand: b.brand,
    size: b.size,
    createdAt: b.createdAt.toISOString(),
    category: b.category ?? null,
    submittedBy: b.submittedBy ?? null,
  }));
  const total = pending.length + brandItems.length;
```

(c) Replace `pending.length` in the summary paragraph with `total` (three occurrences), and pass the new prop: `<SubmissionQueue initialComparisons={comparisons} initialBrandItems={brandItems} />`.

- [ ] **Step 6: Verify**

Run: `npx vitest run src/app/api/admin src/components/admin` → PASS. Run: `npx tsc --noEmit` → no output.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/admin src/components/admin src/app/admin/page.tsx
git commit -m "feat(admin): review new brand items; approving a store brand approves its hub"
```

---

### Task 27: Seed — build hubs for seeded grocery pairs

**Files:**
- Modify: `prisma/seed.ts`

The seed is for local and dev databases only. Never run it against production; it deletes everything first.

- [ ] **Step 1: Add imports**

After the `PrismaNeon` import at the top of `prisma/seed.ts`, add:

```ts
import { planBrandItems } from "../src/lib/brand-items";
import { PHARMA_CATEGORY_SLUGS } from "../src/lib/integrity";
```

- [ ] **Step 2: Clear brand items**

In Step 1 (clear existing data), directly after `await prisma.productComparison.deleteMany();`, add:

```ts
  await prisma.brandItem.deleteMany();
```

- [ ] **Step 3: Build hubs after the comparisons are created**

Directly after the line ``console.log(`Created ${allComparisons.length} product comparisons.`);``, add:

```ts
  // ─── Brand item hubs ─────────────────────────────────────────────────────
  // The same planner the production backfill uses, so local data matches.

  const categorySlugById = new Map(
    [grocery, health, cleaning, baby, personalCare, petSupplies, electronics, homeGarden].map(
      (c) => [c.id, c.slug]
    )
  );
  const seededPairs = await prisma.productComparison.findMany({
    select: {
      id: true,
      status: true,
      nameBrand: true,
      nameBrandProductName: true,
      categoryId: true,
      brandItemId: true,
    },
  });
  const hubPlan = planBrandItems(
    seededPairs.map((p) => ({ ...p, category: { slug: categorySlugById.get(p.categoryId) ?? "" } })),
    { excludeCategorySlugs: PHARMA_CATEGORY_SLUGS }
  );
  for (const planned of hubPlan.items) {
    const hub = await prisma.brandItem.create({
      data: {
        slug: planned.slug,
        name: planned.name,
        brand: planned.brand,
        categoryId: planned.categoryId,
        status: planned.status,
        submittedById: admin.id,
      },
    });
    await prisma.productComparison.updateMany({
      where: { id: { in: planned.comparisonIds } },
      data: { brandItemId: hub.id },
    });
  }
  console.log(`Created ${hubPlan.items.length} brand item hubs.`);
  if (hubPlan.nearDuplicates.length) {
    console.log("Near-duplicate brand item keys (not merged):", hubPlan.nearDuplicates);
  }
```

- [ ] **Step 4: Check it compiles under tsx without touching a database**

`prisma/` is excluded from `tsc`, so check the import graph by transpiling only:

Run: `npx tsx --eval "import('./src/lib/brand-items').then(m => console.log(typeof m.planBrandItems))"`
Expected: `function`

Do **not** run `npx prisma db seed` unless `DATABASE_URL` points at a disposable dev database (see Task 29, Step 4).

- [ ] **Step 5: Commit**

```bash
git add prisma/seed.ts
git commit -m "chore(seed): group seeded grocery pairs into brand item hubs"
```

---

### Task 28: Documentation

**Files:**
- Modify: `CLAUDE.md`
- Modify: `docs/superpowers/specs/2026-10-03-grocery-brand-item-hubs-design.md`

- [ ] **Step 1: Update `CLAUDE.md`**

Make these edits:

(a) Replace the first paragraph under `## Project Overview` with:

```markdown
Community-driven website where shoppers look up a name-brand grocery item and see which store-brand alternatives other shoppers say are worth buying. **Grocery-first:** each name-brand item has a hub page (`/item/[slug]`) listing every store brand with one-tap "Worth it / Close enough / Stick with brand" ratings. Pharma pages (FDA Orange Book) remain as a secondary section with sourced equivalence answers.
```

(b) In `## Project Structure`, add under `app/`: `item/[slug]/            # Brand item hub (ISR 60s, never reads the session)` and `api/brand-items/        # Search/fetch/create brand items`. Add under `components/`: `hub/                    # BrandItemCard, AlternativeRow, HubAlternatives`. Add under `lib/`:

```
    brand-items.ts        # planBrandItems() — pure grouping of pairs into hubs; brandItemKey()
    hub.ts                # Pure hub shaping: toAlternativeView, rankAlternatives, summarizeHub, collapseToHubs
    hub-queries.ts        # getHub(), getHubCards() — DB loaders
    vote-labels.ts        # Vote wording per variant (grocery/pharma); formatCommunityRead()
    pending-vote.ts       # Holds a signed-out vote in sessionStorage across sign-in
    safe-callback.ts      # Same-site-only callbackUrl for the sign-in page
    slugify.ts            # Pure slugify (scripts and seed import it)
```

(c) In `## Data Model`, add as the first bullet:

```markdown
- **BrandItem** — a name-brand product a shopper recognises (`name`, `brand`, `size?`, `categoryId`, `status`). Its store-brand alternatives are `ProductComparison` rows with `brandItemId` set. Pharma comparisons never have a `brandItemId`.
```

(d) Add a new section before `### Equivalence — the primary answer`:

```markdown
### Grocery hubs and voting — the primary experience

- A hub lists approved alternatives ranked by live votes (`rankAlternatives`): verdict strength, then vote count, then savings.
- Community read (`describeCommunityRead`): 0 votes → "No ratings yet"; 1–4 → "Early read: 2 of 3 say worth it" (no badge); ≥5 → verdict.
- One-tap voting: signed-out taps are stored under `sessionStorage["gon:pendingVote"]` (30-minute TTL), the reader signs in via `/auth/signin?callbackUrl=…#vote-<id>`, and `VoteButtons` casts the held vote on return. There is no account-age block; rate limiting still applies.
- Hub pages are ISR-cached. The reader's votes for every row load in one call: `GET /api/votes?comparisonIds=a,b,c` (max 50).
- Admins' own brand items and store brands are created APPROVED; everyone else's go to the admin queue. Approving a store brand approves its pending hub; rejecting a hub rejects its pending store brands.
- Indexing: hubs with ≥1 approved alternative are indexed and in the sitemap; pair pages are indexed when they have a sourced basis or ≥5 real votes.
```

(e) In `### Equivalence — the primary answer`, change the heading to `### Equivalence — the pharma answer` and change the first sentence "**The site is fact-first.**" to "**Pharma pages are fact-first.**"

(f) In `### Vote integrity — read before touching votes`, replace "Votes are the *secondary* signal" with "For pharma, votes are the *secondary* signal; for grocery they are the answer, which makes the integrity rule below even more important".

(g) In `## Admin Operations`, replace the `fix-integrity.ts` comment with "# Reconcile stored vote counters against real Vote rows and downgrade uncited CONFIRMED evidence. Dry-run. (It no longer unpublishes anything.)" and add:

````markdown
```bash
# Additive BrandItem migration (table, column, FKs). Safe before deploy.
npx tsx prisma/apply-brand-item-migration.ts

# Group existing grocery/household pairs into hubs. Dry-run by default.
npx tsx scripts/build-brand-items.ts
```
````

(h) Replace the **Launch order** paragraph with the sequence from Phase 3 of `docs/superpowers/plans/2026-10-03-grocery-brand-item-hubs.md` (steps L1–L9, one line each).

(i) In `## Conventions`, replace "All 505 tests must pass" with "All tests must pass".

- [ ] **Step 2: Note the planning refinements in the spec**

Append to `docs/superpowers/specs/2026-10-03-grocery-brand-item-hubs-design.md`:

```markdown

## Refinements made during planning

- The brand item key strips a leading brand from the product name, so "Bumble Bee Chunk Light Tuna" and "Chunk Light Tuna" (brand Bumble Bee) are one item.
- Homepage suggestions are coffee, ketchup, tuna, yogurt, flour, spaghetti — the seed has no cereal, peanut butter or paper towel items.
- Category counts keep counting approved comparisons (each store version is one).
- Grocery pair pages hide the "We haven't verified this one yet" banner; pharma pages keep it.
- Top Rated shows most-rated store brands (live votes) above verified generics.
- The submit form does not prefill the name-brand price from earlier alternatives (deferred; prices vary by store).
```

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md docs/superpowers/specs/2026-10-03-grocery-brand-item-hubs-design.md
git commit -m "docs: describe the grocery-first hub architecture and launch order"
```

---

### Task 29: Full verification

**Files:** none (fix forward in the task that owns any failure)

- [ ] **Step 1: Full suite, types, lint**

Run: `npm test` → all pass; the count is Task 0's baseline plus the new tests.
Run: `npx tsc --noEmit` → no output.
Run: `npx eslint src --max-warnings=0` → no output.

- [ ] **Step 2: Production build**

Run: `npm run build`
Expected: completes; the route list includes `ƒ /item/[slug]` or `● /item/[slug]` with revalidate 60, and `/compare/[slug]` still shows revalidate 60. If `/item/[slug]` is listed as fully dynamic (`ƒ` with no revalidate), something on the page reads cookies or headers — find and remove it.

The build may query the database for ISR pages. Every query is wrapped in `try/catch`, so a database without the new schema produces empty pages, not a failed build. It only reads.

- [ ] **Step 3: Leftover references**

Run: `git grep -n "Contribute\|share your experience\|Submit a comparison" -- src ':!**/__tests__/**'`
Expected: only `Footer.tsx` ("Contribute" link to `/submit`, intentionally unchanged). Fix anything else.

- [ ] **Step 4: Browser check (only with a disposable database — ask the owner first)**

`.env` points at production, which does not have the new schema yet, and voting locally would write to it. Ask the owner whether to create a Neon **branch** of the production database (Neon console → Branches → New branch; free tier includes branches). With its connection string in a local `.env.development.local` as `DATABASE_URL`:

```bash
npx prisma db push
npx prisma db seed
```

Then start the dev server with `preview_start` (config `name` from `.claude/launch.json`) and check:
1. `/` shows "Is the store brand worth it?", grocery suggestions, and "Recently Added" hub cards.
2. `/item/<a seeded hub slug>` shows store brands with three vote buttons each.
3. Signed out, tapping "Worth it" goes to `/auth/signin?callbackUrl=…`.
4. `/submit?brandItem=<slug>` (signed out) offers sign-in with the return path.
5. `/compare/<a grocery pair slug>` links back to its hub.
6. Mobile width (375px): hub rows and vote buttons fit without horizontal scroll.

If the owner declines a branch database, skip this step and say so in the PR description.

- [ ] **Step 5: Hand off**

Use superpowers:finishing-a-development-branch. The PR targets `master` and includes the `claude/website-review-roadmap-d90d45` commits this branch was built on. The PR description lists Phase 3 below as the post-merge checklist. Do not merge; merging deploys to production.

---

# Phase 3 — Launch (owner-run or owner-confirmed, one step at a time)

Every step touches production. Run each only after the owner says yes **to that step**. `DATABASE_URL` in `.env` must point at production for L1, L2, L4–L7; confirm the host each script prints before answering `y`.

- [ ] **L1. Equivalence migration (additive, existing script)**
  `npx tsx prisma/apply-equivalence-migration.ts` → every step `✓`.

- [ ] **L2. Brand item migration (additive)**
  `npx tsx prisma/apply-brand-item-migration.ts` → prints the host, asks to confirm, every step `✓`. The deployed old code ignores the new table and column.

- [ ] **L2b. Moderation migration (additive)**
  `npx tsx prisma/apply-moderation-migration.ts` → prints the host, asks to confirm, every step `✓`. Adds `User.bannedAt` and the `OutdatedFlag` table; the deployed old code ignores both.

- [ ] **L3. Merge the PR**
  Owner merges into `master`; Vercel deploys. Wait for the deployment to show **Ready**, then check `https://genericornot.com/` loads.

- [ ] **L4. Schema sync**
  `npx prisma db push` → its only change should be dropping `fdaGenericDrugId` (and it may warn about data loss in that unused, empty column). If it proposes anything touching `BrandItem` or `brandItemId`, stop and compare against `prisma/apply-brand-item-migration.ts`.

- [ ] **L5. Integrity fix**
  `npx tsx scripts/fix-integrity.ts` (dry run) → owner reviews the counter resets → `npx tsx scripts/fix-integrity.ts --apply`. Nothing is unpublished.

- [ ] **L6. Build hubs**
  `npx tsx scripts/build-brand-items.ts` (dry run) → owner reviews the item list, near-duplicates and mixed categories, fixes source rows if needed → `npx tsx scripts/build-brand-items.ts --apply`.

- [ ] **L7. Pharma pages (optional)**
  `npx tsx scripts/generate-drug-pages.ts --limit 300` (dry run) → owner decides → `--apply`.

- [ ] **L8. Smoke test production**
  Homepage shows hub cards; one hub page loads; sign in with Google, tap a vote on a hub, confirm it sticks after reload; sign out, tap a vote, sign in, confirm "Saved your vote"; `https://genericornot.com/sitemap.xml` lists `/item/` URLs.

- [ ] **L9. Owner: search engines**
  Submit `https://genericornot.com/sitemap.xml` in Google Search Console and Bing Webmaster Tools.
