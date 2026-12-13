# Pharma Focus & Modern Product Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Narrow GenericOrNot's focus to pharmaceuticals (OTC + Rx) as a test case, back it with FDA Orange Book authoritative data, and ship a redesigned comparison page with Linear/Vercel/Stripe craft that still generalizes past pharma.

**Architecture:** Additive schema — new `FdaDrug` model + nullable pharma fields on `ProductComparison` (graceful degradation, no feature flags). Redesigned `/compare/[slug]` built around a new `AnswerCard` with a discriminated-union `ScientificSignal` and parallel "real-world" vote signal. FDA data ingested by idempotent monthly importer (CLI); admin links comparisons to FDA rows via separate CLI. Visual system rename `glass` → `card` + tighter tokens applied site-wide first, then new components built on top.

**Tech Stack:** Next.js 16.2.2 App Router, TypeScript, Prisma v7 + `@prisma/adapter-neon`, Tailwind CSS v4 (`@utility`), Vitest 4.1.2 + React Testing Library + happy-dom.

**Source spec:** `docs/superpowers/specs/2026-04-20-pharma-focus-and-modern-product-page-design.md`

**Total phases:** 6 (A–F). Each phase is independently committable. Suggested phase branch: `pharma-phase-<letter>`.

---

## Conventions Used in This Plan

- **Every task** follows TDD where applicable: write failing test → run to confirm fail → minimal implementation → run to confirm pass → commit.
- **Exact file paths** given for every create/modify/delete.
- **Every code block is complete** — no "add validation" placeholders. If you need judgment, the plan spells out the decision.
- **Commits are frequent** — usually 1 commit per task. Hooks must pass. Never `--no-verify` unless the user explicitly says so.
- **Run commands as given.** `npm test` runs all 349+ tests; most tasks use `npm test -- <path>` to run a single file.
- **Branch:** Work directly on `master` (small team, Vercel auto-deploys). If a phase is risky or in flight across days, the agent may open a feature branch — but this is not required.
- **Do not delete files** during the TDD red phase. Only delete in the explicit "delete" step.
- **Before starting any task,** re-read the corresponding spec section in `docs/superpowers/specs/2026-04-20-pharma-focus-and-modern-product-page-design.md`.

---

# Phase A — Schema + FDA Import

**Phase goal:** Add `FdaDrug` model + pharma fields on `ProductComparison`, build Orange Book parser + importer, backfill existing pharma comparisons, and link 5–10 priority Rx comparisons to FDA rows. No user-visible change.

**Phase exit criteria:** `prisma db push` succeeded locally + prod; 40k+ FdaDrug rows imported on both; `Lipitor` / `Ibuprofen` / `Atorvastatin` lookup by `activeIngredient` works; at least 5 existing pharma comparisons have `fdaGenericDrugId` set.

---

### Task A1: Add FdaDrug model + pharma fields to schema

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add FdaDrug model**

Append this to `prisma/schema.prisma` above the `ProductComparison` model:

```prisma
model FdaDrug {
  id               String    @id @default(uuid())
  applNo           String
  productNo        String
  activeIngredient String
  strength         String
  dosageForm       String
  route            String
  teCode           String?
  abRating         String?
  rld              Boolean   @default(false)
  applicant        String
  tradeName        String?
  marketingStatus  String
  approvalDate     DateTime?
  updatedAt        DateTime  @updatedAt

  comparisons ProductComparison[]

  @@unique([applNo, productNo])
  @@index([activeIngredient, strength])
  @@index([tradeName])
}
```

- [ ] **Step 2: Add pharma fields to ProductComparison**

Inside the existing `ProductComparison` model, add these fields **right after `flagCount`** (before the `searchVector` line). Keep all nullable:

```prisma
  // Pharma identity (all nullable; non-pharma ignores)
  activeIngredient     String?
  strength             String?
  dosageForm           String?
  route                String?
  isPrescription       Boolean?

  // FDA linkage (points at generic's row; AB rating lives on FdaDrug)
  fdaGenericDrugId     String?
  fdaGenericDrug       FdaDrug? @relation(fields: [fdaGenericDrugId], references: [id])

  // Outbound affiliate URLs
  goodRxUrl            String?
  costPlusUrl          String?
  amazonPharmacyUrl    String?

  // Manually-curated savings range
  typicalSavingsPctMin Int?
  typicalSavingsPctMax Int?

  // Freeform allergen/ingredient notes
  allergenNotes        String?
```

- [ ] **Step 3: Push schema to local DB**

Run: `npx prisma db push`
Expected: success, "Your database is now in sync with your Prisma schema."

- [ ] **Step 4: Regenerate Prisma client**

Run: `npx prisma generate`
Expected: "Generated Prisma Client"

- [ ] **Step 5: Verify compilation**

Run: `npm run build`
Expected: build succeeds. TypeScript sees new fields as nullable, existing code unaffected.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat(schema): add FdaDrug model + pharma fields on ProductComparison"
```

---

### Task A2: Write pure Orange Book row parser with tests

**Files:**
- Create: `prisma/orange-book-parser.ts`
- Create: `prisma/__tests__/orange-book-parser.test.ts`

Reference spec §"FDA Orange Book Import" → "Parser notes".

- [ ] **Step 1: Write failing tests**

Create `prisma/__tests__/orange-book-parser.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { parseOrangeBookRow, ORANGE_BOOK_HEADER } from "../orange-book-parser";

describe("parseOrangeBookRow", () => {
  const header = ORANGE_BOOK_HEADER;

  it("parses a valid Rx row", () => {
    // Real-ish Orange Book columns: Ingredient|DF;Route|Trade_Name|Applicant|Strength|Appl_Type|Appl_No|Product_No|TE_Code|Approval_Date|RLD|RS|Type|Applicant_Full_Name
    const row =
      "ATORVASTATIN CALCIUM|TABLET;ORAL|LIPITOR|PFIZER|10MG|N|020702|001|AB|Dec 17, 1996|Yes|Yes|RX|PFIZER IRELAND PHARMACEUTICALS";
    const result = parseOrangeBookRow(row, header);
    expect(result).not.toBeNull();
    expect(result!.applNo).toBe("020702");
    expect(result!.productNo).toBe("001");
    expect(result!.activeIngredient).toBe("ATORVASTATIN CALCIUM");
    expect(result!.strength).toBe("10MG");
    expect(result!.dosageForm).toBe("TABLET");
    expect(result!.route).toBe("ORAL");
    expect(result!.tradeName).toBe("LIPITOR");
    expect(result!.applicant).toBe("PFIZER");
    expect(result!.teCode).toBe("AB");
    expect(result!.abRating).toBe("AB");
    expect(result!.rld).toBe(true);
    expect(result!.marketingStatus).toBe("Prescription");
    expect(result!.approvalDate?.getUTCFullYear()).toBe(1996);
  });

  it("strips numeric suffix from TE code to derive abRating", () => {
    const row =
      "WARFARIN SODIUM|TABLET;ORAL|COUMADIN|BMS|5MG|N|009218|020|AB1|Jul 01, 1997|No|No|RX|BRISTOL";
    const result = parseOrangeBookRow(row, header);
    expect(result!.teCode).toBe("AB1");
    expect(result!.abRating).toBe("AB");
  });

  it("returns null abRating when TE code is empty", () => {
    const row =
      "SOMETHING|TABLET;ORAL|BRAND|APPL|1MG|N|999999|001||Jan 01, 2000|No|No|RX|FULL NAME";
    const result = parseOrangeBookRow(row, header);
    expect(result!.teCode).toBeNull();
    expect(result!.abRating).toBeNull();
  });

  it("normalizes 'Approved Prior to Jan 1, 1982' to null date", () => {
    const row =
      "ASPIRIN|TABLET;ORAL|BAYER|BAYER|325MG|N|000001|001|AA|Approved Prior to Jan 1, 1982|No|No|OTC|BAYER FULL";
    const result = parseOrangeBookRow(row, header);
    expect(result!.approvalDate).toBeNull();
  });

  it("maps Type field to marketingStatus", () => {
    const rx =
      "DRUG|TABLET;ORAL|BRAND|APPL|1MG|N|111111|001|AB|Jan 01, 2000|No|No|RX|FULL";
    const otc =
      "DRUG|TABLET;ORAL|BRAND|APPL|1MG|N|222222|001|AB|Jan 01, 2000|No|No|OTC|FULL";
    const discn =
      "DRUG|TABLET;ORAL|BRAND|APPL|1MG|N|333333|001|AB|Jan 01, 2000|No|No|DISCN|FULL";
    expect(parseOrangeBookRow(rx, header)!.marketingStatus).toBe("Prescription");
    expect(parseOrangeBookRow(otc, header)!.marketingStatus).toBe("OTC");
    expect(parseOrangeBookRow(discn, header)!.marketingStatus).toBe("Discontinued");
  });

  it("preserves combo ingredients as-is", () => {
    const row =
      "AMLODIPINE BESYLATE; ATORVASTATIN CALCIUM|TABLET;ORAL|CADUET|PFIZER|2.5MG;10MG|N|021540|001|AB|Jan 30, 2004|Yes|Yes|RX|PFIZER";
    const result = parseOrangeBookRow(row, header);
    expect(result!.activeIngredient).toBe("AMLODIPINE BESYLATE; ATORVASTATIN CALCIUM");
    expect(result!.strength).toBe("2.5MG;10MG");
  });

  it("returns null for wrong column count (malformed row)", () => {
    const row = "ATORVASTATIN|TABLET";
    expect(parseOrangeBookRow(row, header)).toBeNull();
  });

  it("trims whitespace from each field", () => {
    const row =
      "  ATORVASTATIN CALCIUM | TABLET;ORAL | LIPITOR | PFIZER | 10MG |N|020702|001|AB|Dec 17, 1996|Yes|Yes|RX|PFIZER ";
    const result = parseOrangeBookRow(row, header);
    expect(result!.activeIngredient).toBe("ATORVASTATIN CALCIUM");
    expect(result!.tradeName).toBe("LIPITOR");
  });

  it("interprets RLD='Yes' as true, anything else as false", () => {
    const header = ORANGE_BOOK_HEADER;
    const yes =
      "DRUG|TABLET;ORAL|BRAND|APPL|1MG|N|111111|001|AB|Jan 01, 2000|Yes|No|RX|FULL";
    const no =
      "DRUG|TABLET;ORAL|BRAND|APPL|1MG|N|222222|001|AB|Jan 01, 2000|No|No|RX|FULL";
    expect(parseOrangeBookRow(yes, header)!.rld).toBe(true);
    expect(parseOrangeBookRow(no, header)!.rld).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- prisma/__tests__/orange-book-parser.test.ts`
Expected: FAIL with "Cannot find module '../orange-book-parser'"

- [ ] **Step 3: Implement the parser**

Create `prisma/orange-book-parser.ts`:

```typescript
export const ORANGE_BOOK_HEADER = [
  "Ingredient",
  "DF_Route",
  "Trade_Name",
  "Applicant",
  "Strength",
  "Appl_Type",
  "Appl_No",
  "Product_No",
  "TE_Code",
  "Approval_Date",
  "RLD",
  "RS",
  "Type",
  "Applicant_Full_Name",
] as const;

export interface FdaDrugRecord {
  applNo: string;
  productNo: string;
  activeIngredient: string;
  strength: string;
  dosageForm: string;
  route: string;
  teCode: string | null;
  abRating: string | null;
  rld: boolean;
  applicant: string;
  tradeName: string | null;
  marketingStatus: string;
  approvalDate: Date | null;
}

const TYPE_MAP: Record<string, string> = {
  RX: "Prescription",
  OTC: "OTC",
  DISCN: "Discontinued",
};

function stripNumericSuffix(teCode: string): string {
  // "AB1" → "AB"; "AB"  → "AB"; "AP2" → "AP"
  return teCode.replace(/\d+$/, "");
}

function parseApprovalDate(raw: string): Date | null {
  if (!raw || raw.startsWith("Approved Prior")) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseOrangeBookRow(
  line: string,
  header: readonly string[] = ORANGE_BOOK_HEADER,
): FdaDrugRecord | null {
  const parts = line.split("|").map((s) => s.trim());
  if (parts.length !== header.length) return null;

  const [
    ingredient,
    dfRoute,
    tradeName,
    applicant,
    strength,
    ,            // Appl_Type (unused)
    applNo,
    productNo,
    teCodeRaw,
    approvalDateRaw,
    rldRaw,
    ,            // RS (unused)
    type,
    ,            // Applicant_Full_Name (unused)
  ] = parts;

  const [dosageForm = "", route = ""] = dfRoute.split(";").map((s) => s.trim());
  const teCode = teCodeRaw === "" ? null : teCodeRaw;
  const abRating = teCode ? stripNumericSuffix(teCode) : null;

  return {
    applNo,
    productNo,
    activeIngredient: ingredient,
    strength,
    dosageForm,
    route,
    teCode,
    abRating,
    rld: rldRaw === "Yes",
    applicant,
    tradeName: tradeName === "" ? null : tradeName,
    marketingStatus: TYPE_MAP[type] ?? type,
    approvalDate: parseApprovalDate(approvalDateRaw),
  };
}
```

- [ ] **Step 4: Run tests to verify all pass**

Run: `npm test -- prisma/__tests__/orange-book-parser.test.ts`
Expected: all 9 tests pass.

- [ ] **Step 5: Commit**

```bash
git add prisma/orange-book-parser.ts prisma/__tests__/orange-book-parser.test.ts
git commit -m "feat(fda): add Orange Book pure row parser with tests"
```

---

### Task A3: Build CLI importer that calls parser

**Files:**
- Create: `prisma/import-orange-book.ts`

Reference spec §"Import flow".

- [ ] **Step 1: Write the importer**

Create `prisma/import-orange-book.ts`:

```typescript
/**
 * Orange Book importer.
 *
 * Usage:
 *   npx tsx prisma/import-orange-book.ts <path-to-products.txt>
 *
 * Idempotent — safe to re-run monthly. Upserts on (applNo, productNo).
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { ORANGE_BOOK_HEADER, parseOrangeBookRow } from "./orange-book-parser";

const BATCH_SIZE = 100;

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: npx tsx prisma/import-orange-book.ts <products.txt>");
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const adapter = new PrismaNeon({ connectionString });
  const prisma = new PrismaClient({ adapter });

  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    console.error(`Could not read ${path}: ${(err as Error).message}`);
    process.exit(1);
  }

  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    console.error("File has no data rows");
    process.exit(1);
  }

  // Validate header matches what we expect (best-effort)
  const headerCols = lines[0].split("|").map((s) => s.trim());
  if (headerCols.length !== ORANGE_BOOK_HEADER.length) {
    console.warn(
      `Warning: header has ${headerCols.length} cols, expected ${ORANGE_BOOK_HEADER.length}. Parser will reject rows with wrong count.`,
    );
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let batch: ReturnType<typeof parseOrangeBookRow>[] = [];

  async function flush() {
    const valid = batch.filter((r): r is NonNullable<typeof r> => r !== null);
    for (const rec of valid) {
      try {
        const existing = await prisma.fdaDrug.findUnique({
          where: { applNo_productNo: { applNo: rec.applNo, productNo: rec.productNo } },
          select: { id: true },
        });
        await prisma.fdaDrug.upsert({
          where: { applNo_productNo: { applNo: rec.applNo, productNo: rec.productNo } },
          create: rec,
          update: rec,
        });
        if (existing) updated++;
        else inserted++;
      } catch (err) {
        console.error(`Failed to upsert ${rec.applNo}/${rec.productNo}: ${(err as Error).message}`);
        skipped++;
      }
    }
    batch = [];
  }

  for (let i = 1; i < lines.length; i++) {
    const parsed = parseOrangeBookRow(lines[i]);
    if (parsed === null) {
      console.warn(`line ${i + 1}: skipped (malformed row)`);
      skipped++;
      continue;
    }
    batch.push(parsed);
    if (batch.length >= BATCH_SIZE) await flush();
  }
  if (batch.length) await flush();

  console.log(
    `Import complete: ${inserted} inserted, ${updated} updated, ${skipped} skipped, ${inserted + updated + skipped} total processed`,
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit prisma/import-orange-book.ts` (expect success; `tsconfig.json` excludes `prisma/` from build but we manually verify).
If errors, fix them before committing.

- [ ] **Step 3: Commit**

```bash
git add prisma/import-orange-book.ts
git commit -m "feat(fda): add Orange Book CLI importer"
```

---

### Task A4: Run importer against local DB + spot-check

**Manual step — not committed.**

- [ ] **Step 1: Download Orange Book**

Fetch the current Orange Book zip from https://www.fda.gov/drugs/drug-approvals-and-databases/orange-book-data-files and extract `products.txt` to `/tmp/products.txt` (Linux/WSL) or a local path on Windows.

- [ ] **Step 2: Run importer against local DB**

Ensure `.env` `DATABASE_URL` points at the local/dev Neon branch (NOT production yet).
Run: `npx tsx prisma/import-orange-book.ts /tmp/products.txt`
Expected: summary line ~`40,000 inserted, 0 updated, N skipped`. Takes a few minutes.

- [ ] **Step 3: Spot-check via Prisma Studio**

Run: `npx prisma studio`
Query `FdaDrug` table for:
- `tradeName = "LIPITOR"` → expect rows with `activeIngredient = "ATORVASTATIN CALCIUM"`, various strengths, `rld = true`
- `activeIngredient = "IBUPROFEN"` → expect many generic rows + some OTC
- Pick one row with `teCode = "AB1"` → verify `abRating = "AB"`

If any spot-check fails, fix parser, re-run importer, repeat.

- [ ] **Step 4: Run against production Neon DB**

Temporarily switch `.env` `DATABASE_URL` to production connection string.
Run: `npx tsx prisma/import-orange-book.ts /tmp/products.txt`
Expected: same summary. Restore `.env` afterward.

**Commit:** none (manual data operation only).

---

### Task A5: Write FDA linking CLI

**Files:**
- Create: `scripts/link-fda.ts`

Reference spec §"Linking comparisons to FDA entries (CLI-only in v1)".

- [ ] **Step 1: Implement the CLI**

Create `scripts/link-fda.ts`:

```typescript
/**
 * Interactive CLI to link a ProductComparison to an FdaDrug row.
 *
 * Usage:
 *   npx tsx scripts/link-fda.ts <comparison-slug>
 */
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error("Usage: npx tsx scripts/link-fda.ts <comparison-slug>");
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }
  const adapter = new PrismaNeon({ connectionString });
  const prisma = new PrismaClient({ adapter });

  const comparison = await prisma.productComparison.findUnique({
    where: { slug },
    select: {
      id: true,
      genericProductName: true,
      nameBrandProductName: true,
      activeIngredient: true,
      strength: true,
      fdaGenericDrugId: true,
    },
  });
  if (!comparison) {
    console.error(`Comparison '${slug}' not found`);
    process.exit(1);
  }

  console.log(`\nComparison: ${comparison.nameBrandProductName} vs ${comparison.genericProductName}`);
  console.log(`  activeIngredient: ${comparison.activeIngredient ?? "(not set)"}`);
  console.log(`  strength:         ${comparison.strength ?? "(not set)"}`);
  console.log(`  current FDA link: ${comparison.fdaGenericDrugId ?? "(none)"}\n`);

  if (!comparison.activeIngredient) {
    console.error("activeIngredient is not set on this comparison. Set it first, then re-run.");
    process.exit(1);
  }

  // Fuzzy: case-insensitive match on activeIngredient, optionally filter by strength.
  const needle = comparison.activeIngredient.toUpperCase();
  const candidates = await prisma.fdaDrug.findMany({
    where: {
      activeIngredient: { contains: needle, mode: "insensitive" },
      ...(comparison.strength
        ? { strength: { contains: comparison.strength, mode: "insensitive" } }
        : {}),
    },
    orderBy: [{ rld: "desc" }, { applicant: "asc" }],
    take: 15,
  });

  if (candidates.length === 0) {
    console.log("No FdaDrug candidates matched. Try loosening activeIngredient.");
    process.exit(0);
  }

  console.log("Candidates (pick the GENERIC, not the brand — brand has rld=true):");
  candidates.forEach((c, i) => {
    console.log(
      `  [${i}] ${c.activeIngredient} ${c.strength} ${c.dosageForm}/${c.route} — ${c.applicant}${
        c.tradeName ? ` (${c.tradeName})` : ""
      }${c.rld ? " [RLD/BRAND]" : ""} TE=${c.teCode ?? "-"} AB=${c.abRating ?? "-"} appl=${c.applNo}`,
    );
  });

  const rl = readline.createInterface({ input: stdin, output: stdout });
  const answer = (await rl.question("\nPick index (or blank to abort): ")).trim();
  rl.close();

  if (answer === "") {
    console.log("Aborted.");
    process.exit(0);
  }
  const idx = Number(answer);
  if (!Number.isInteger(idx) || idx < 0 || idx >= candidates.length) {
    console.error("Invalid index.");
    process.exit(1);
  }

  const chosen = candidates[idx];
  await prisma.productComparison.update({
    where: { id: comparison.id },
    data: { fdaGenericDrugId: chosen.id },
  });
  console.log(`\nLinked ${slug} → ${chosen.applNo}/${chosen.productNo} (${chosen.applicant})`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Commit**

```bash
git add scripts/link-fda.ts
git commit -m "feat(fda): add CLI to link comparisons to FdaDrug rows"
```

---

### Task A6: Backfill pharma fields on existing pharma comparisons

**Files:**
- Create: `scripts/backfill-pharma-fields.ts`

This is a one-off data script. Goal: find every existing `ProductComparison` whose category is Pharmacy/Pharma and set `activeIngredient`, `strength`, `dosageForm`, `route`, `isPrescription` where known. Unknowns stay null — admin can fill in via Prisma Studio later.

- [ ] **Step 1: Identify the pharma category slug**

Run: `npx prisma studio` → inspect `Category` table → note the pharma category's `id` and `slug`. Likely `pharmacy` or `health`. If multiple pharma-ish categories exist (e.g., `pharmacy` + `health`), treat both as pharma.

Record the slug(s) you find below in Step 2.

- [ ] **Step 2: Write the backfill script**

Create `scripts/backfill-pharma-fields.ts`:

```typescript
/**
 * One-off backfill: populate pharma fields on existing comparisons in the pharma category.
 *
 * Strategy: lookup each comparison's genericProductName against FdaDrug.activeIngredient;
 * if a unique-ish match exists, use it to populate activeIngredient/strength/dosageForm/route.
 * Marks isPrescription=true for Rx hits, false for OTC hits. Leaves nulls if no match.
 *
 * Run:  npx tsx scripts/backfill-pharma-fields.ts
 */
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

// TODO: set this to the slug(s) identified in Task A6 Step 1
const PHARMA_CATEGORY_SLUGS = ["pharmacy", "health"];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL not set");
  const adapter = new PrismaNeon({ connectionString });
  const prisma = new PrismaClient({ adapter });

  const comparisons = await prisma.productComparison.findMany({
    where: { category: { slug: { in: PHARMA_CATEGORY_SLUGS } } },
    select: {
      id: true,
      slug: true,
      genericProductName: true,
      nameBrandProductName: true,
      activeIngredient: true,
    },
  });

  console.log(`Found ${comparisons.length} pharma comparisons`);

  let updated = 0;
  for (const c of comparisons) {
    if (c.activeIngredient) continue; // already populated; skip

    // Very rough: try matching a single-word ingredient embedded in genericProductName
    // (e.g. "Kirkland Ibuprofen 200mg" → "IBUPROFEN")
    const tokens = c.genericProductName
      .toUpperCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 5);

    let match = null as Awaited<ReturnType<typeof prisma.fdaDrug.findFirst>> | null;
    for (const token of tokens) {
      match = await prisma.fdaDrug.findFirst({
        where: { activeIngredient: { contains: token, mode: "insensitive" } },
        orderBy: { rld: "desc" },
      });
      if (match) break;
    }
    if (!match) {
      console.log(`  ${c.slug}: no FdaDrug match — leaving nulls`);
      continue;
    }

    await prisma.productComparison.update({
      where: { id: c.id },
      data: {
        activeIngredient: match.activeIngredient,
        strength: match.strength,
        dosageForm: match.dosageForm,
        route: match.route,
        isPrescription: match.marketingStatus === "Prescription",
      },
    });
    updated++;
    console.log(`  ${c.slug}: set ${match.activeIngredient} / ${match.strength} / ${match.marketingStatus}`);
  }

  console.log(`\nUpdated ${updated} comparisons`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 3: Edit `PHARMA_CATEGORY_SLUGS` to match reality**

Set the constant to the slug(s) you identified in Step 1.

- [ ] **Step 4: Run against local DB first**

Run: `npx tsx scripts/backfill-pharma-fields.ts`
Expected: a report. Spot-check 2-3 updated rows in Prisma Studio.

- [ ] **Step 5: Run against production DB**

Temporarily point `.env` `DATABASE_URL` at production; run again; restore `.env`.

- [ ] **Step 6: Commit script (so it's version-controlled for audit trail)**

```bash
git add scripts/backfill-pharma-fields.ts
git commit -m "chore(pharma): add one-off backfill script for pharma fields"
```

---

### Task A7: Link 5–10 priority Rx comparisons as smoke test

**Manual step — uses the CLI from A5.**

- [ ] **Step 1: Pick priority Rx comparisons**

Candidate list (pick 5–10 that exist in seed / prod):
- `lipitor-vs-atorvastatin`
- `synthroid-vs-levothyroxine`
- `zoloft-vs-sertraline`
- `prozac-vs-fluoxetine`
- `metformin` variants
- `nexium-vs-omeprazole` (or esomeprazole)
- `prilosec-vs-omeprazole`
- `lexapro-vs-escitalopram`
- `crestor-vs-rosuvastatin`
- `prinivil-vs-lisinopril`

Use `npx prisma studio` (or `prisma` queries) to find which slugs actually exist.

- [ ] **Step 2: Run link-fda for each**

For each existing slug:
```
npx tsx scripts/link-fda.ts <slug>
```
Pick the **generic** row (not the RLD/BRAND row). Verify `fdaGenericDrugId` is set in Prisma Studio after each.

- [ ] **Step 3: Verify via a quick query**

In Prisma Studio, filter `ProductComparison` where `fdaGenericDrugId` is not null. Confirm 5–10 rows.

**Commit:** none (manual data operation).

---

**End of Phase A.** Phase A exit: schema pushed local+prod, 40k FdaDrug rows imported in both, 5–10 comparisons linked. No user-visible change.

---

# Phase B — Visual System Refactor (site-wide, subtle)

**Phase goal:** Rename `glass` → `card`, tighten typography + spacing tokens, add new utilities. Mechanical sweep across ~30 component files. Smoke-test all 14 pages. No new features.

**Phase exit criteria:** `npm test` fully green; `npm run build` clean; manual smoke-test of all 14 pages shows no layout regressions.

**Framing:** This is a mechanical find-replace sweep + smoke-test, not a surgical refactor. Don't rearchitect components — just swap tokens.

---

### Task B1: Add new CSS utilities to globals.css

**Files:**
- Modify: `src/app/globals.css`

- [ ] **Step 1: Add new utilities (append after existing `@utility` blocks, before scrollbar styles)**

Open `src/app/globals.css` and add these blocks after the `gradient-divider` utility (around line 117), before the `::-webkit-scrollbar` rules:

```css
/* ── Card utilities (new, replacing `glass`) ── */
@utility card {
  background: #ffffff;
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(13, 27, 74, 0.04);
}

@utility card-hover {
  &:hover {
    background: var(--surface-hover);
    border-color: var(--border-hover);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
    transform: translateY(-1px);
    transition: all 150ms ease-out;
  }
}

@utility card-elevated {
  background: linear-gradient(180deg, #fafafa 0%, #ffffff 100%);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 2px 6px rgba(13, 27, 74, 0.05);
}

/* ── Chips (new, for Rx/OTC badges, tag pills) ── */
@utility chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.01em;
  line-height: 1;
  background: #f3f4f6;
  color: #374151;
}

/* ── Statistic text (new, for hero numbers) ── */
@utility stat-large {
  font-size: 48px;
  font-feature-settings: "tnum";
  letter-spacing: -0.02em;
  line-height: 1;
  font-weight: 600;
}

@utility stat-medium {
  font-size: 24px;
  font-feature-settings: "tnum";
  letter-spacing: -0.01em;
  line-height: 1.1;
  font-weight: 600;
}

/* ── Gradient helper for card-elevated top edge ── */
@utility gradient-card-top {
  background: linear-gradient(180deg, #fafafa 0%, #ffffff 100%);
}
```

Leave existing `glass` + `glass-hover` utilities in place for now — Task B3 renames usage first, B4 removes the aliases.

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: clean build (new utilities aren't used anywhere yet).

- [ ] **Step 3: Commit**

```bash
git add src/app/globals.css
git commit -m "feat(css): add card/chip/stat utilities for new visual system"
```

---

### Task B2: Rename glass → card site-wide (mechanical sweep)

**Files:**
- Modify: all ~26 files listed in Grep output (see "Approach" below)

**Approach:** Find-replace. Don't change structure.

- [ ] **Step 1: Run find-replace across TS/TSX files**

Run:
```bash
grep -rl "glass" src/ --include="*.tsx" --include="*.ts" | xargs sed -i 's/\bglass-hover\b/card-hover/g; s/\bglass\b/card/g'
```

(On Windows/PowerShell without sed: use an editor's project-wide replace, or use the file list from the Grep tool to Edit each file. The substitution is literal `glass` → `card` and `glass-hover` → `card-hover`.)

- [ ] **Step 2: Verify no `glass` usage remains in src/**

Run: `grep -rn "glass" src/ --include="*.tsx" --include="*.ts"`
Expected: no matches. (If `globals.css` still has `@utility glass` blocks, that's OK — handled in B4.)

- [ ] **Step 3: Run tests**

Run: `npm test`
Expected: all tests still pass (we only changed className strings, which aren't asserted on).

- [ ] **Step 4: Run build**

Run: `npm run build`
Expected: clean build. Tailwind v4 picks up the new `card` utility.

- [ ] **Step 5: Manual smoke test**

Run: `npm run dev` → open http://localhost:3000 → click through:
- Home (`/`)
- A category (`/categories/<slug>`)
- A comparison (`/compare/<slug>`)
- Top rated (`/top-rated`)
- New (`/new`)
- Search (`/search?q=ibuprofen`)

Expect cards still render (white bg + subtle border/shadow), no black/broken styles. Stop dev server when done.

- [ ] **Step 6: Commit**

```bash
git add src/
git commit -m "refactor(css): rename glass → card utility sitewide"
```

---

### Task B3: Tighten spacing and radius across comparison + home components

**Files (only the visually-prominent ones — avoid scope creep):**
- Modify: `src/components/comparison/*.tsx` (all)
- Modify: `src/components/home/*.tsx` (all)
- Modify: `src/components/category/*.tsx` (all)

- [ ] **Step 1: Sweep rounded-2xl → rounded-xl in component files**

Run a scoped find-replace in the three directories above. Example:

```bash
grep -rl "rounded-2xl" src/components/comparison src/components/home src/components/category | xargs sed -i 's/\brounded-2xl\b/rounded-xl/g'
```

Do **not** sweep `src/app/**` — hero sections on pages may deliberately keep 16px radius.

- [ ] **Step 2: Run tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 3: Smoke test via `npm run dev`**

Same sanity check as B2 step 5. Cards should look slightly tighter.

- [ ] **Step 4: Commit**

```bash
git add src/components/
git commit -m "refactor(ui): tighten card radius (2xl → xl) in component directories"
```

---

### Task B4: Remove legacy `glass` aliases from globals.css

**Files:**
- Modify: `src/app/globals.css`

- [ ] **Step 1: Delete the two `glass` utility blocks**

In `src/app/globals.css`, delete the two blocks:
```css
@utility glass { ... }
@utility glass-hover { ... }
```
(lines 47–60 in the current file; exact line numbers may differ after B1.)

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: clean. If anything still references `glass`, build fails — fix then retry.

- [ ] **Step 3: Run tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add src/app/globals.css
git commit -m "refactor(css): remove legacy glass utility aliases"
```

---

**End of Phase B.** Phase B exit: `card`/`chip`/`stat-*` utilities in place, `glass` gone, ~30 component files swept, all tests pass, 14 pages smoke-tested.

---

# Phase C — New Comparison Page

**Phase goal:** Build `AnswerCard` + supporting components, rewrite `/compare/[slug]/page.tsx`, delete retired components, keep non-pharma rendering graceful.

**Phase exit criteria:** All tests pass (including new ones); manual smoke-test of one Rx comparison, one OTC comparison, one non-pharma comparison shows correct per-variant rendering; old `BrandHero` + `GenericAlternative` + their tests deleted.

**Mindset:** Build new components **next to** old ones; rewrite the page to use them; delete the old only at the end of the phase. This keeps the build green throughout.

---

### Task C1: Create ScientificSignal type + helper

**Files:**
- Create: `src/lib/scientific-signal.ts`
- Create: `src/lib/__tests__/scientific-signal.test.ts`

Reference spec §"Component contracts" → `ScientificSignal`.

- [ ] **Step 1: Write failing tests**

Create `src/lib/__tests__/scientific-signal.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { deriveScientificSignal } from "../scientific-signal";

describe("deriveScientificSignal", () => {
  it("returns fda-ab-rated when FDA row is linked with abRating", () => {
    const sig = deriveScientificSignal({
      isPrescription: true,
      activeIngredient: "ATORVASTATIN CALCIUM",
      strength: "10MG",
      fdaGenericDrug: { abRating: "AB", applicant: "TEVA" },
    });
    expect(sig).toEqual({ kind: "fda-ab-rated", abRating: "AB", applicant: "TEVA" });
  });

  it("returns same-active-ingredient when OTC with activeIngredient+strength but no FDA link", () => {
    const sig = deriveScientificSignal({
      isPrescription: false,
      activeIngredient: "Ibuprofen",
      strength: "200mg",
      fdaGenericDrug: null,
    });
    expect(sig).toEqual({
      kind: "same-active-ingredient",
      activeIngredient: "Ibuprofen",
      strength: "200mg",
    });
  });

  it("returns unknown when isPrescription is null (non-pharma)", () => {
    const sig = deriveScientificSignal({
      isPrescription: null,
      activeIngredient: null,
      strength: null,
      fdaGenericDrug: null,
    });
    expect(sig).toEqual({ kind: "unknown" });
  });

  it("returns unknown when pharma but missing activeIngredient", () => {
    const sig = deriveScientificSignal({
      isPrescription: true,
      activeIngredient: null,
      strength: null,
      fdaGenericDrug: null,
    });
    expect(sig).toEqual({ kind: "unknown" });
  });

  it("falls back to same-active-ingredient when Rx but abRating is null on linked FDA row", () => {
    const sig = deriveScientificSignal({
      isPrescription: true,
      activeIngredient: "SOMETHING",
      strength: "5MG",
      fdaGenericDrug: { abRating: null, applicant: "APPL" },
    });
    expect(sig).toEqual({
      kind: "same-active-ingredient",
      activeIngredient: "SOMETHING",
      strength: "5MG",
    });
  });
});
```

- [ ] **Step 2: Run to verify fail**

Run: `npm test -- src/lib/__tests__/scientific-signal.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

Create `src/lib/scientific-signal.ts`:

```typescript
export type ScientificSignal =
  | { kind: "fda-ab-rated"; abRating: string; applicant: string }
  | { kind: "same-active-ingredient"; activeIngredient: string; strength: string }
  | { kind: "unknown" };

export interface ScientificSignalInput {
  isPrescription: boolean | null;
  activeIngredient: string | null;
  strength: string | null;
  fdaGenericDrug: { abRating: string | null; applicant: string } | null;
}

export function deriveScientificSignal(input: ScientificSignalInput): ScientificSignal {
  const { isPrescription, activeIngredient, strength, fdaGenericDrug } = input;

  // non-pharma or un-flagged row
  if (isPrescription === null) return { kind: "unknown" };

  // Rx with FDA AB rating — strongest signal
  if (fdaGenericDrug?.abRating && fdaGenericDrug.abRating.length > 0) {
    return {
      kind: "fda-ab-rated",
      abRating: fdaGenericDrug.abRating,
      applicant: fdaGenericDrug.applicant,
    };
  }

  // OTC with ingredient/strength, or Rx without FDA link, or Rx where abRating is null
  if (activeIngredient && strength) {
    return { kind: "same-active-ingredient", activeIngredient, strength };
  }

  return { kind: "unknown" };
}

/** Convenience: derives display kind ("rx" | "otc" | null) for RxOtcBadge. */
export function deriveDrugClass(isPrescription: boolean | null): "rx" | "otc" | null {
  if (isPrescription === true) return "rx";
  if (isPrescription === false) return "otc";
  return null;
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- src/lib/__tests__/scientific-signal.test.ts`
Expected: all 5 pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scientific-signal.ts src/lib/__tests__/scientific-signal.test.ts
git commit -m "feat(pharma): add ScientificSignal discriminated union + derivation helper"
```

---

### Task C2: Build RxOtcBadge component

**Files:**
- Create: `src/components/comparison/RxOtcBadge.tsx`
- Create: `src/components/comparison/__tests__/RxOtcBadge.test.tsx`

- [ ] **Step 1: Write failing tests**

Create `src/components/comparison/__tests__/RxOtcBadge.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RxOtcBadge } from "../RxOtcBadge";

describe("RxOtcBadge", () => {
  it("renders 'Rx' when drugClass is rx", () => {
    render(<RxOtcBadge drugClass="rx" />);
    expect(screen.getByText("Rx")).toBeInTheDocument();
  });

  it("renders 'OTC' when drugClass is otc", () => {
    render(<RxOtcBadge drugClass="otc" />);
    expect(screen.getByText("OTC")).toBeInTheDocument();
  });

  it("renders nothing when drugClass is null", () => {
    const { container } = render(<RxOtcBadge drugClass={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

Run: `npm test -- src/components/comparison/__tests__/RxOtcBadge.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `src/components/comparison/RxOtcBadge.tsx`:

```tsx
interface RxOtcBadgeProps {
  drugClass: "rx" | "otc" | null;
}

export function RxOtcBadge({ drugClass }: RxOtcBadgeProps) {
  if (drugClass === null) return null;
  const label = drugClass === "rx" ? "Rx" : "OTC";
  return (
    <span className="chip" aria-label={drugClass === "rx" ? "Prescription" : "Over the counter"}>
      {label}
    </span>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

Run: `npm test -- src/components/comparison/__tests__/RxOtcBadge.test.tsx`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/RxOtcBadge.tsx src/components/comparison/__tests__/RxOtcBadge.test.tsx
git commit -m "feat(ui): add RxOtcBadge component"
```

---

### Task C3: Build ScientificSignalBadge

**Files:**
- Create: `src/components/comparison/ScientificSignalBadge.tsx`
- Create: `src/components/comparison/__tests__/ScientificSignalBadge.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScientificSignalBadge } from "../ScientificSignalBadge";

describe("ScientificSignalBadge", () => {
  it("renders FDA AB-rating with applicant for fda-ab-rated", () => {
    render(
      <ScientificSignalBadge
        signal={{ kind: "fda-ab-rated", abRating: "AB", applicant: "TEVA" }}
      />,
    );
    expect(screen.getByText(/FDA/)).toBeInTheDocument();
    expect(screen.getByText(/AB/)).toBeInTheDocument();
    expect(screen.getByText(/TEVA/)).toBeInTheDocument();
  });

  it("renders ingredient + strength for same-active-ingredient", () => {
    render(
      <ScientificSignalBadge
        signal={{ kind: "same-active-ingredient", activeIngredient: "Ibuprofen", strength: "200mg" }}
      />,
    );
    expect(screen.getByText(/Ibuprofen/)).toBeInTheDocument();
    expect(screen.getByText(/200mg/)).toBeInTheDocument();
  });

  it("renders neutral 'Not catalogued' for unknown", () => {
    render(<ScientificSignalBadge signal={{ kind: "unknown" }} />);
    expect(screen.getByText(/not catalogued/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

Run: `npm test -- src/components/comparison/__tests__/ScientificSignalBadge.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `src/components/comparison/ScientificSignalBadge.tsx`:

```tsx
import type { ScientificSignal } from "@/lib/scientific-signal";

interface Props {
  signal: ScientificSignal;
}

export function ScientificSignalBadge({ signal }: Props) {
  if (signal.kind === "fda-ab-rated") {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wider text-blue-700 font-semibold">
          Scientific signal
        </span>
        <p className="text-sm text-gray-900">
          <span className="font-semibold text-blue-700">FDA</span>{" "}
          <span className="font-semibold">{signal.abRating}</span>-rated bioequivalent
        </p>
        <p className="text-xs text-gray-500">Manufactured by {signal.applicant}</p>
      </div>
    );
  }
  if (signal.kind === "same-active-ingredient") {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wider text-blue-700 font-semibold">
          Scientific signal
        </span>
        <p className="text-sm text-gray-900">
          Same active ingredient:{" "}
          <span className="font-semibold">{signal.activeIngredient}</span> {signal.strength}
        </p>
      </div>
    );
  }
  // unknown
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wider text-gray-400 font-semibold">
        Scientific signal
      </span>
      <p className="text-sm text-gray-500">Active ingredients not catalogued</p>
    </div>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

Run: `npm test -- src/components/comparison/__tests__/ScientificSignalBadge.test.tsx`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/ScientificSignalBadge.tsx src/components/comparison/__tests__/ScientificSignalBadge.test.tsx
git commit -m "feat(ui): add ScientificSignalBadge with discriminated union"
```

---

### Task C4: Build RealWorldSignalBadge

**Files:**
- Create: `src/components/comparison/RealWorldSignalBadge.tsx`
- Create: `src/components/comparison/__tests__/RealWorldSignalBadge.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RealWorldSignalBadge } from "../RealWorldSignalBadge";

describe("RealWorldSignalBadge", () => {
  it("shows SAME_QUALITY with percent and total", () => {
    render(
      <RealWorldSignalBadge
        verdict="SAME_QUALITY"
        voteCounts={{ sameQuality: 70, closeEnough: 20, notWorthIt: 10 }}
        totalVotes={100}
      />,
    );
    expect(screen.getByText(/Same quality/i)).toBeInTheDocument();
    expect(screen.getByText(/70%/)).toBeInTheDocument();
    expect(screen.getByText(/100 votes/)).toBeInTheDocument();
  });

  it("shows PENDING when totalVotes < 5", () => {
    render(
      <RealWorldSignalBadge
        verdict="PENDING"
        voteCounts={{ sameQuality: 1, closeEnough: 0, notWorthIt: 0 }}
        totalVotes={1}
      />,
    );
    expect(screen.getByText(/needs more votes/i)).toBeInTheDocument();
  });

  it("shows NOT_WORTH_IT with top percent", () => {
    render(
      <RealWorldSignalBadge
        verdict="NOT_WORTH_IT"
        voteCounts={{ sameQuality: 10, closeEnough: 20, notWorthIt: 70 }}
        totalVotes={100}
      />,
    );
    expect(screen.getByText(/Stick with brand/i)).toBeInTheDocument();
    expect(screen.getByText(/70%/)).toBeInTheDocument();
  });

  it("shows MIXED when verdict is MIXED", () => {
    render(
      <RealWorldSignalBadge
        verdict="MIXED"
        voteCounts={{ sameQuality: 33, closeEnough: 33, notWorthIt: 34 }}
        totalVotes={100}
      />,
    );
    expect(screen.getByText(/Mixed/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/RealWorldSignalBadge.tsx`:

```tsx
type Verdict = "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" | "MIXED" | "PENDING";

interface Props {
  verdict: Verdict;
  voteCounts: { sameQuality: number; closeEnough: number; notWorthIt: number };
  totalVotes: number;
}

const VERDICT_LABEL: Record<Exclude<Verdict, "PENDING">, string> = {
  SAME_QUALITY: "Same quality",
  CLOSE_ENOUGH: "Close enough",
  NOT_WORTH_IT: "Stick with brand",
  MIXED: "Mixed opinions",
};

const VERDICT_COLOR: Record<Exclude<Verdict, "PENDING">, string> = {
  SAME_QUALITY: "text-emerald-700",
  CLOSE_ENOUGH: "text-amber-700",
  NOT_WORTH_IT: "text-red-700",
  MIXED: "text-gray-700",
};

function topPercent(
  verdict: Verdict,
  vc: Props["voteCounts"],
  total: number,
): number {
  if (total === 0) return 0;
  const pcts = {
    SAME_QUALITY: (vc.sameQuality / total) * 100,
    CLOSE_ENOUGH: (vc.closeEnough / total) * 100,
    NOT_WORTH_IT: (vc.notWorthIt / total) * 100,
    MIXED: Math.max(vc.sameQuality, vc.closeEnough, vc.notWorthIt) / total * 100,
  } as const;
  return Math.round(pcts[verdict as keyof typeof pcts] ?? 0);
}

export function RealWorldSignalBadge({ verdict, voteCounts, totalVotes }: Props) {
  if (verdict === "PENDING") {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wider text-gray-400 font-semibold">
          Real-world signal
        </span>
        <p className="text-sm text-gray-500">Needs more votes ({totalVotes}/5)</p>
      </div>
    );
  }
  const pct = topPercent(verdict, voteCounts, totalVotes);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wider text-gray-500 font-semibold">
        Real-world signal
      </span>
      <p className={`text-sm font-semibold ${VERDICT_COLOR[verdict]}`}>
        {VERDICT_LABEL[verdict]}
      </p>
      <p className="text-xs text-gray-500">
        {pct}% of {totalVotes} votes
      </p>
    </div>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/RealWorldSignalBadge.tsx src/components/comparison/__tests__/RealWorldSignalBadge.test.tsx
git commit -m "feat(ui): add RealWorldSignalBadge"
```

---

### Task C5: Build BuyButton

**Files:**
- Create: `src/components/comparison/BuyButton.tsx`
- Create: `src/components/comparison/__tests__/BuyButton.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BuyButton } from "../BuyButton";

describe("BuyButton", () => {
  it("renders anchor with rel='nofollow sponsored' and target=_blank", () => {
    render(<BuyButton provider="goodRx" url="https://goodrx.com/lipitor" />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("rel", "nofollow sponsored noopener");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("appends utm_source=genericornot to URL", () => {
    render(<BuyButton provider="costPlus" url="https://costplusdrugs.com/medications/atorvastatin" />);
    const link = screen.getByRole("link") as HTMLAnchorElement;
    expect(link.href).toContain("utm_source=genericornot");
  });

  it("preserves existing query params when appending UTM", () => {
    render(<BuyButton provider="amazonPharmacy" url="https://pharmacy.amazon.com/search?q=atorvastatin" />);
    const link = screen.getByRole("link") as HTMLAnchorElement;
    expect(link.href).toContain("q=atorvastatin");
    expect(link.href).toContain("utm_source=genericornot");
  });

  it("renders provider label", () => {
    render(<BuyButton provider="goodRx" url="https://goodrx.com/x" />);
    expect(screen.getByText(/GoodRx/)).toBeInTheDocument();
  });

  it("renders nothing for an invalid URL", () => {
    const { container } = render(<BuyButton provider="goodRx" url="not a url" />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/BuyButton.tsx`:

```tsx
export type BuyProvider = "goodRx" | "costPlus" | "amazonPharmacy";

interface Props {
  provider: BuyProvider;
  url: string;
}

const LABELS: Record<BuyProvider, string> = {
  goodRx: "GoodRx",
  costPlus: "Cost Plus Drugs",
  amazonPharmacy: "Amazon Pharmacy",
};

function withUtm(rawUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  u.searchParams.set("utm_source", "genericornot");
  return u.toString();
}

export function BuyButton({ provider, url }: Props) {
  const target = withUtm(url);
  if (!target) return null;
  return (
    <a
      href={target}
      target="_blank"
      rel="nofollow sponsored noopener"
      aria-label={`Check price at ${LABELS[provider]}`}
      className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-900 transition-all hover:border-gray-300 hover:shadow-sm"
    >
      <span>{LABELS[provider]}</span>
      <span className="text-gray-400" aria-hidden="true">→</span>
    </a>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/BuyButton.tsx src/components/comparison/__tests__/BuyButton.test.tsx
git commit -m "feat(affiliate): add BuyButton with UTM + rel=nofollow sponsored"
```

---

### Task C6: Build SavingsRow

**Files:**
- Create: `src/components/comparison/SavingsRow.tsx`
- Create: `src/components/comparison/__tests__/SavingsRow.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SavingsRow } from "../SavingsRow";

describe("SavingsRow", () => {
  it("renders savings range when provided", () => {
    const { container } = render(
      <SavingsRow
        savingsPctRange={{ min: 60, max: 85 }}
        calculatedSavingsPct={null}
        buyLinks={{}}
      />,
    );
    expect(container.textContent).toMatch(/60.*85.*%/);
    expect(screen.getByText(/typically/i)).toBeInTheDocument();
  });

  it("renders calculated savings when only calculated is provided", () => {
    render(
      <SavingsRow
        savingsPctRange={null}
        calculatedSavingsPct={72}
        buyLinks={{}}
      />,
    );
    expect(screen.getByText(/72%/)).toBeInTheDocument();
  });

  it("prefers range over calculated when both provided", () => {
    render(
      <SavingsRow
        savingsPctRange={{ min: 40, max: 60 }}
        calculatedSavingsPct={55}
        buyLinks={{}}
      />,
    );
    expect(screen.getByText(/40.*60.*%/)).toBeInTheDocument();
  });

  it("renders nothing when no data and no links", () => {
    const { container } = render(
      <SavingsRow savingsPctRange={null} calculatedSavingsPct={null} buyLinks={{}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders buy buttons when links provided even without savings", () => {
    render(
      <SavingsRow
        savingsPctRange={null}
        calculatedSavingsPct={null}
        buyLinks={{ goodRx: "https://goodrx.com/x" }}
      />,
    );
    expect(screen.getByText(/GoodRx/)).toBeInTheDocument();
  });

  it("renders up to 3 buy buttons", () => {
    render(
      <SavingsRow
        savingsPctRange={{ min: 50, max: 70 }}
        calculatedSavingsPct={null}
        buyLinks={{
          goodRx: "https://goodrx.com/x",
          costPlus: "https://costplusdrugs.com/x",
          amazonPharmacy: "https://pharmacy.amazon.com/x",
        }}
      />,
    );
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/SavingsRow.tsx`:

```tsx
import { BuyButton, type BuyProvider } from "./BuyButton";

interface Props {
  savingsPctRange: { min: number; max: number } | null;
  calculatedSavingsPct: number | null;
  buyLinks: Partial<Record<BuyProvider, string>>;
}

export function SavingsRow({ savingsPctRange, calculatedSavingsPct, buyLinks }: Props) {
  const hasLinks = Object.values(buyLinks).some(Boolean);
  const hasSavings = savingsPctRange !== null || calculatedSavingsPct !== null;
  if (!hasLinks && !hasSavings) return null;

  const savingsText = savingsPctRange
    ? `~${savingsPctRange.min}–${savingsPctRange.max}% cheaper`
    : calculatedSavingsPct !== null
      ? `~${calculatedSavingsPct}% cheaper`
      : null;

  return (
    <div className="flex flex-col gap-3 border-t border-gray-200 pt-4">
      {savingsText && (
        <div className="flex items-baseline gap-2">
          <span className="stat-large text-emerald-700">{savingsText.split(" ")[0]}</span>
          <span className="text-sm text-gray-500">
            {savingsPctRange ? "typically cheaper than brand" : "cheaper than brand"}
          </span>
        </div>
      )}
      {hasLinks && (
        <div className="flex flex-wrap gap-2">
          {(["goodRx", "costPlus", "amazonPharmacy"] as BuyProvider[]).map((p) =>
            buyLinks[p] ? <BuyButton key={p} provider={p} url={buyLinks[p]!} /> : null,
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/SavingsRow.tsx src/components/comparison/__tests__/SavingsRow.test.tsx
git commit -m "feat(ui): add SavingsRow with range/calc fallback + buy buttons"
```

---

### Task C7: Build DrugFactsPanel (replaces QuickFacts)

**Files:**
- Create: `src/components/comparison/DrugFactsPanel.tsx`
- Create: `src/components/comparison/__tests__/DrugFactsPanel.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DrugFactsPanel } from "../DrugFactsPanel";

describe("DrugFactsPanel", () => {
  it("renders full panel when pharma fields populated", () => {
    render(
      <DrugFactsPanel
        activeIngredient="Atorvastatin Calcium"
        strength="10mg"
        dosageForm="Tablet"
        route="Oral"
        manufacturer="Teva Pharmaceuticals"
        allergenNotes="Contains lactose."
      />,
    );
    expect(screen.getByText(/Atorvastatin Calcium/)).toBeInTheDocument();
    expect(screen.getByText(/10mg/)).toBeInTheDocument();
    expect(screen.getByText(/Tablet/)).toBeInTheDocument();
    expect(screen.getByText(/Oral/)).toBeInTheDocument();
    expect(screen.getByText(/Teva Pharmaceuticals/)).toBeInTheDocument();
    expect(screen.getByText(/Contains lactose/)).toBeInTheDocument();
  });

  it("renders nothing when activeIngredient is null", () => {
    const { container } = render(
      <DrugFactsPanel
        activeIngredient={null}
        strength={null}
        dosageForm={null}
        route={null}
        manufacturer={null}
        allergenNotes={null}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("escapes potentially-HTML content in allergenNotes (renders as text)", () => {
    render(
      <DrugFactsPanel
        activeIngredient="Ibuprofen"
        strength="200mg"
        dosageForm="Tablet"
        route="Oral"
        manufacturer="Generic"
        allergenNotes="<script>alert(1)</script>"
      />,
    );
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    // If React rendered it as HTML, the string wouldn't show literally
  });

  it("omits rows for individual missing fields but still shows panel if activeIngredient set", () => {
    render(
      <DrugFactsPanel
        activeIngredient="Ibuprofen"
        strength={null}
        dosageForm="Tablet"
        route="Oral"
        manufacturer={null}
        allergenNotes={null}
      />,
    );
    expect(screen.getByText(/Ibuprofen/)).toBeInTheDocument();
    expect(screen.getByText(/Tablet/)).toBeInTheDocument();
    expect(screen.queryByText(/Strength/i)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/DrugFactsPanel.tsx`:

```tsx
interface Props {
  activeIngredient: string | null;
  strength: string | null;
  dosageForm: string | null;
  route: string | null;
  manufacturer: string | null;
  allergenNotes: string | null;
}

function Row({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-4 py-2 border-b border-gray-100 last:border-0">
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="text-sm font-medium text-gray-900 text-right">{value}</dd>
    </div>
  );
}

export function DrugFactsPanel({
  activeIngredient,
  strength,
  dosageForm,
  route,
  manufacturer,
  allergenNotes,
}: Props) {
  if (!activeIngredient) return null;
  return (
    <section className="card p-6 space-y-3" aria-label="Drug facts">
      <h2 className="accent-line text-base font-semibold text-gray-900">Drug facts</h2>
      <dl>
        <Row label="Active ingredient" value={activeIngredient} />
        {strength && <Row label="Strength" value={strength} />}
        <Row label="Form" value={dosageForm} />
        <Row label="Route" value={route} />
        <Row label="Manufacturer" value={manufacturer} />
      </dl>
      {allergenNotes && (
        <div className="pt-2 border-t border-gray-100">
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-1">Notes</p>
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{allergenNotes}</p>
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/DrugFactsPanel.tsx src/components/comparison/__tests__/DrugFactsPanel.test.tsx
git commit -m "feat(ui): add DrugFactsPanel (replaces QuickFacts for pharma layout)"
```

---

### Task C8: Build Breadcrumb

**Files:**
- Create: `src/components/comparison/Breadcrumb.tsx`
- Create: `src/components/comparison/__tests__/Breadcrumb.test.tsx`

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Breadcrumb } from "../Breadcrumb";

describe("Breadcrumb", () => {
  it("renders category link + current page", () => {
    render(
      <Breadcrumb
        items={[
          { label: "Pharmacy", href: "/categories/pharmacy" },
          { label: "Lipitor vs Atorvastatin" },
        ]}
      />,
    );
    const link = screen.getByRole("link", { name: /Pharmacy/ });
    expect(link).toHaveAttribute("href", "/categories/pharmacy");
    expect(screen.getByText(/Lipitor vs Atorvastatin/)).toBeInTheDocument();
  });

  it("renders as nav with aria-label Breadcrumb", () => {
    render(<Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Current" }]} />);
    expect(screen.getByRole("navigation", { name: /breadcrumb/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/Breadcrumb.tsx`:

```tsx
import Link from "next/link";

interface Item {
  label: string;
  href?: string;
}

interface Props {
  items: Item[];
}

export function Breadcrumb({ items }: Props) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-gray-500">
      <ol className="flex flex-wrap gap-2 items-center">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-2">
            {item.href ? (
              <Link href={item.href} className="hover:text-gray-900 transition-colors">
                {item.label}
              </Link>
            ) : (
              <span className="text-gray-700">{item.label}</span>
            )}
            {i < items.length - 1 && <span className="text-gray-300" aria-hidden="true">/</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/Breadcrumb.tsx src/components/comparison/__tests__/Breadcrumb.test.tsx
git commit -m "feat(ui): add Breadcrumb component"
```

---

### Task C9: Build RelatedComparisons stub

**Files:**
- Create: `src/components/comparison/RelatedComparisons.tsx`
- Create: `src/components/comparison/__tests__/RelatedComparisons.test.tsx`

Lightweight v1: shows up to 4 other comparisons that share `activeIngredient` (pharma) or share `categoryId` (non-pharma). Data fetched server-side and passed as prop.

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RelatedComparisons } from "../RelatedComparisons";

describe("RelatedComparisons", () => {
  it("renders related links", () => {
    render(
      <RelatedComparisons
        related={[
          { slug: "crestor-vs-rosuvastatin", brand: "Crestor", generic: "Rosuvastatin" },
          { slug: "zocor-vs-simvastatin", brand: "Zocor", generic: "Simvastatin" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: /Crestor.*Rosuvastatin/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zocor.*Simvastatin/i })).toBeInTheDocument();
  });

  it("renders nothing when related list empty", () => {
    const { container } = render(<RelatedComparisons related={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/RelatedComparisons.tsx`:

```tsx
import Link from "next/link";

interface Related {
  slug: string;
  brand: string;
  generic: string;
}

interface Props {
  related: Related[];
}

export function RelatedComparisons({ related }: Props) {
  if (related.length === 0) return null;
  return (
    <section aria-label="Related comparisons" className="space-y-3">
      <h2 className="accent-line text-base font-semibold text-gray-900">Related comparisons</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {related.map((r) => (
          <li key={r.slug}>
            <Link
              href={`/compare/${r.slug}`}
              className="card card-hover block p-4 text-sm"
            >
              <span className="font-medium text-gray-900">{r.brand}</span>
              <span className="text-gray-400"> vs </span>
              <span className="text-gray-700">{r.generic}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/RelatedComparisons.tsx src/components/comparison/__tests__/RelatedComparisons.test.tsx
git commit -m "feat(ui): add RelatedComparisons component"
```

---

### Task C10: Build AnswerCard (the big one)

**Files:**
- Create: `src/components/comparison/AnswerCard.tsx`
- Create: `src/components/comparison/__tests__/AnswerCard.test.tsx`

Reference spec §"Component contracts" → `AnswerCardProps`.

- [ ] **Step 1: Write failing tests**

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AnswerCard } from "../AnswerCard";

const baseProps = {
  brandName: "Lipitor",
  genericName: "Atorvastatin",
  verdict: "SAME_QUALITY" as const,
  confidenceScore: 80,
  totalVotes: 100,
  voteCounts: { sameQuality: 70, closeEnough: 20, notWorthIt: 10 },
  calculatedSavingsPct: null,
  buyLinks: {},
  lastVerifiedAt: null,
  flaggedOutdated: false,
  slug: "lipitor-vs-atorvastatin",
};

describe("AnswerCard", () => {
  it("renders Rx variant with FDA signal + savings range + buy links", () => {
    render(
      <AnswerCard
        {...baseProps}
        drugClass="rx"
        scientificSignal={{ kind: "fda-ab-rated", abRating: "AB", applicant: "TEVA" }}
        savingsPctRange={{ min: 60, max: 85 }}
        buyLinks={{ goodRx: "https://goodrx.com/lipitor" }}
      />,
    );
    expect(screen.getByText(/Lipitor/)).toBeInTheDocument();
    expect(screen.getByText(/Atorvastatin/)).toBeInTheDocument();
    expect(screen.getByText("Rx")).toBeInTheDocument();
    expect(screen.getByText(/FDA/)).toBeInTheDocument();
    expect(screen.getByText(/AB/)).toBeInTheDocument();
    expect(screen.getByText(/Same quality/i)).toBeInTheDocument();
    expect(screen.getByText(/GoodRx/)).toBeInTheDocument();
  });

  it("renders OTC variant with same-ingredient signal", () => {
    render(
      <AnswerCard
        {...baseProps}
        brandName="Advil"
        genericName="Kirkland Ibuprofen"
        drugClass="otc"
        scientificSignal={{
          kind: "same-active-ingredient",
          activeIngredient: "Ibuprofen",
          strength: "200mg",
        }}
        savingsPctRange={{ min: 30, max: 50 }}
      />,
    );
    expect(screen.getByText("OTC")).toBeInTheDocument();
    expect(screen.getByText(/Ibuprofen/)).toBeInTheDocument();
    expect(screen.getByText(/200mg/)).toBeInTheDocument();
  });

  it("renders non-pharma variant: no Rx/OTC badge, unknown signal", () => {
    render(
      <AnswerCard
        {...baseProps}
        brandName="Gillette"
        genericName="Harry's"
        drugClass={null}
        scientificSignal={{ kind: "unknown" }}
        savingsPctRange={null}
      />,
    );
    expect(screen.queryByText("Rx")).not.toBeInTheDocument();
    expect(screen.queryByText("OTC")).not.toBeInTheDocument();
    expect(screen.getByText(/not catalogued/i)).toBeInTheDocument();
  });

  it("hides SavingsRow when no savings data and no buy links", () => {
    render(
      <AnswerCard
        {...baseProps}
        drugClass={null}
        scientificSignal={{ kind: "unknown" }}
        savingsPctRange={null}
      />,
    );
    expect(screen.queryByText(/cheaper/i)).not.toBeInTheDocument();
  });

  it("shows PENDING real-world signal when verdict is PENDING", () => {
    render(
      <AnswerCard
        {...baseProps}
        verdict="PENDING"
        totalVotes={2}
        voteCounts={{ sameQuality: 1, closeEnough: 1, notWorthIt: 0 }}
        drugClass="rx"
        scientificSignal={{ kind: "fda-ab-rated", abRating: "AB", applicant: "TEVA" }}
        savingsPctRange={null}
      />,
    );
    expect(screen.getByText(/needs more votes/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — confirm fail**

- [ ] **Step 3: Implement**

Create `src/components/comparison/AnswerCard.tsx`:

```tsx
import type { ScientificSignal } from "@/lib/scientific-signal";
import { RxOtcBadge } from "./RxOtcBadge";
import { ScientificSignalBadge } from "./ScientificSignalBadge";
import { RealWorldSignalBadge } from "./RealWorldSignalBadge";
import { SavingsRow } from "./SavingsRow";
import { FreshnessIndicator } from "./FreshnessIndicator";
import { FlagOutdatedButton } from "./FlagOutdatedButton";
import type { BuyProvider } from "./BuyButton";

type Verdict = "SAME_QUALITY" | "CLOSE_ENOUGH" | "NOT_WORTH_IT" | "MIXED" | "PENDING";

export interface AnswerCardProps {
  brandName: string;
  genericName: string;
  drugClass: "rx" | "otc" | null;
  scientificSignal: ScientificSignal;
  verdict: Verdict;
  confidenceScore: number;
  totalVotes: number;
  voteCounts: { sameQuality: number; closeEnough: number; notWorthIt: number };
  savingsPctRange: { min: number; max: number } | null;
  calculatedSavingsPct: number | null;
  buyLinks: Partial<Record<BuyProvider, string>>;
  lastVerifiedAt: string | null;
  flaggedOutdated: boolean;
  slug: string;
}

export function AnswerCard(props: AnswerCardProps) {
  const {
    brandName,
    genericName,
    drugClass,
    scientificSignal,
    verdict,
    totalVotes,
    voteCounts,
    savingsPctRange,
    calculatedSavingsPct,
    buyLinks,
    lastVerifiedAt,
    flaggedOutdated,
    slug,
  } = props;

  return (
    <section
      className="card-elevated p-6 md:p-8 space-y-6 animate-fade-up"
      aria-label="Comparison answer"
    >
      {/* Title row */}
      <header className="space-y-3">
        <div className="flex items-center gap-2">
          <RxOtcBadge drugClass={drugClass} />
        </div>
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight leading-[1.05] text-gray-900">
          <span>{brandName}</span>
          <span className="font-[var(--font-instrument)] italic text-gray-400 mx-2">vs</span>
          <span>{genericName}</span>
        </h1>
      </header>

      {/* Parallel signals */}
      <div className="grid gap-6 md:grid-cols-2 border-t border-gray-200 pt-6">
        <ScientificSignalBadge signal={scientificSignal} />
        <RealWorldSignalBadge
          verdict={verdict}
          voteCounts={voteCounts}
          totalVotes={totalVotes}
        />
      </div>

      {/* Savings + buy buttons */}
      <SavingsRow
        savingsPctRange={savingsPctRange}
        calculatedSavingsPct={calculatedSavingsPct}
        buyLinks={buyLinks}
      />

      {/* Freshness + flag footer */}
      <footer className="flex items-center justify-between gap-4 border-t border-gray-200 pt-4 text-xs text-gray-400">
        <FreshnessIndicator
          lastVerifiedAt={lastVerifiedAt}
          flaggedOutdated={flaggedOutdated}
        />
        <FlagOutdatedButton slug={slug} />
      </footer>
    </section>
  );
}
```

- [ ] **Step 4: Run — confirm pass**

Run: `npm test -- src/components/comparison/__tests__/AnswerCard.test.tsx`
Expected: all 5 pass.

- [ ] **Step 5: Commit**

```bash
git add src/components/comparison/AnswerCard.tsx src/components/comparison/__tests__/AnswerCard.test.tsx
git commit -m "feat(ui): add AnswerCard with parallel signals + savings row"
```

---

### Task C11: Rewrite `/compare/[slug]/page.tsx` to use AnswerCard

**Files:**
- Modify: `src/app/compare/[slug]/page.tsx`

Decisions locked here (from spec Open Questions §):
- **OQ#1:** Non-pharma shows the neutral "Active ingredients not catalogued" chip (ScientificSignalBadge "unknown" branch). Don't hide — keeps layout symmetric.
- **OQ#2:** Sticky "↓ Vote" pill deferred — not built in Phase C.

- [ ] **Step 1: Rewrite the page**

Replace the entire contents of `src/app/compare/[slug]/page.tsx` with:

```tsx
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { computeSavings } from "@/lib/verdict";
import { deriveScientificSignal, deriveDrugClass } from "@/lib/scientific-signal";
import { getComparisonMetadata, getComparisonJsonLd } from "@/lib/seo";
import { AnswerCard } from "@/components/comparison/AnswerCard";
import { Breadcrumb } from "@/components/comparison/Breadcrumb";
import { DrugFactsPanel } from "@/components/comparison/DrugFactsPanel";
import { EvidenceList } from "@/components/comparison/EvidenceList";
import { VoteButtons } from "@/components/comparison/VoteButtons";
import { VoteBreakdown } from "@/components/comparison/VoteBreakdown";
import { EvidenceForm } from "@/components/comparison/EvidenceForm";
import { RelatedComparisons } from "@/components/comparison/RelatedComparisons";

export const revalidate = 60;

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function getComparison(slug: string) {
  try {
    return await prisma.productComparison.findUnique({
      where: { slug },
      include: {
        category: true,
        fdaGenericDrug: true,
        evidence: {
          include: { user: { select: { username: true } } },
          orderBy: { createdAt: "desc" },
        },
        votes: { select: { value: true } },
      },
    });
  } catch {
    return null;
  }
}

async function getRelated(slug: string, activeIngredient: string | null, categoryId: string) {
  try {
    if (activeIngredient) {
      return await prisma.productComparison.findMany({
        where: {
          slug: { not: slug },
          status: "APPROVED",
          activeIngredient: { equals: activeIngredient, mode: "insensitive" },
        },
        take: 4,
        select: { slug: true, nameBrandProductName: true, genericProductName: true },
      });
    }
    return await prisma.productComparison.findMany({
      where: { slug: { not: slug }, status: "APPROVED", categoryId },
      take: 4,
      select: { slug: true, nameBrandProductName: true, genericProductName: true },
    });
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const comparison = await getComparison(slug);
  if (!comparison || comparison.status !== "APPROVED") {
    return { title: "Comparison Not Found — GenericOrNot" };
  }
  return getComparisonMetadata({
    ...comparison,
    genericPrice: comparison.genericPrice ? Number(comparison.genericPrice) : null,
    nameBrandPrice: comparison.nameBrandPrice ? Number(comparison.nameBrandPrice) : null,
  });
}

export default async function ComparisonPage({ params }: PageProps) {
  const { slug } = await params;
  const comparison = await getComparison(slug);
  if (!comparison || comparison.status !== "APPROVED") notFound();

  const genericPrice = comparison.genericPrice ? Number(comparison.genericPrice) : null;
  const nameBrandPrice = comparison.nameBrandPrice ? Number(comparison.nameBrandPrice) : null;
  const calculatedSavingsPct = computeSavings(genericPrice, nameBrandPrice);

  // Compute live vote counts
  const liveVoteCounts = { sameQuality: 0, closeEnough: 0, notWorthIt: 0 };
  for (const v of comparison.votes) {
    if (v.value === "SAME_QUALITY") liveVoteCounts.sameQuality++;
    else if (v.value === "CLOSE_ENOUGH") liveVoteCounts.closeEnough++;
    else if (v.value === "NOT_WORTH_IT") liveVoteCounts.notWorthIt++;
  }

  // Fallback derivation when totalVotes stored but no live Vote rows (seed data)
  function deriveVoteCounts(verdict: string, total: number) {
    if (total === 0) return { sameQuality: 0, closeEnough: 0, notWorthIt: 0 };
    let sq: number, ce: number, nwi: number;
    if (verdict === "SAME_QUALITY") {
      sq = Math.round(total * 0.7);
      ce = Math.round(total * 0.2);
      nwi = total - sq - ce;
    } else if (verdict === "CLOSE_ENOUGH") {
      ce = Math.round(total * 0.5);
      sq = Math.round(total * 0.25);
      nwi = total - sq - ce;
    } else if (verdict === "NOT_WORTH_IT") {
      nwi = Math.round(total * 0.7);
      ce = Math.round(total * 0.2);
      sq = total - nwi - ce;
    } else {
      sq = Math.round(total / 3);
      ce = Math.round(total / 3);
      nwi = total - sq - ce;
    }
    return {
      sameQuality: Math.max(0, sq),
      closeEnough: Math.max(0, ce),
      notWorthIt: Math.max(0, nwi),
    };
  }
  const voteCounts =
    comparison.votes.length > 0
      ? liveVoteCounts
      : deriveVoteCounts(comparison.verdict, comparison.totalVotes);

  // Pharma signal derivation
  const scientificSignal = deriveScientificSignal({
    isPrescription: comparison.isPrescription,
    activeIngredient: comparison.activeIngredient,
    strength: comparison.strength,
    fdaGenericDrug: comparison.fdaGenericDrug
      ? {
          abRating: comparison.fdaGenericDrug.abRating,
          applicant: comparison.fdaGenericDrug.applicant,
        }
      : null,
  });
  const drugClass = deriveDrugClass(comparison.isPrescription);

  // User vote
  const session = await getServerSession(authOptions);
  let userVote: string | null = null;
  if (session?.user?.id) {
    const vote = await prisma.vote.findUnique({
      where: {
        userId_comparisonId: { userId: session.user.id, comparisonId: comparison.id },
      },
      select: { value: true },
    });
    userVote = vote?.value ?? null;
  }

  const evidence = comparison.evidence.map((e) => ({
    id: e.id,
    type: e.type,
    title: e.title,
    content: e.content,
    url: e.url ?? null,
    confidence: e.confidence,
    createdAt: e.createdAt,
    user: { username: e.user.username },
  }));

  const related = await getRelated(slug, comparison.activeIngredient, comparison.categoryId);

  const jsonLd = getComparisonJsonLd({
    ...comparison,
    genericPrice,
    nameBrandPrice,
  });

  const buyLinks = {
    goodRx: comparison.goodRxUrl ?? undefined,
    costPlus: comparison.costPlusUrl ?? undefined,
    amazonPharmacy: comparison.amazonPharmacyUrl ?? undefined,
  };
  const savingsPctRange =
    comparison.typicalSavingsPctMin !== null && comparison.typicalSavingsPctMax !== null
      ? { min: comparison.typicalSavingsPctMin, max: comparison.typicalSavingsPctMax }
      : null;

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="mx-auto max-w-3xl px-4 md:px-6 py-10 md:py-12 space-y-10 md:space-y-12">
        <Breadcrumb
          items={[
            { label: "Home", href: "/" },
            {
              label: comparison.category?.name ?? "Category",
              href: `/categories/${comparison.category?.slug ?? ""}`,
            },
            { label: `${comparison.nameBrandProductName} vs ${comparison.genericProductName}` },
          ]}
        />

        <AnswerCard
          brandName={comparison.nameBrandProductName}
          genericName={comparison.genericProductName}
          drugClass={drugClass}
          scientificSignal={scientificSignal}
          verdict={comparison.verdict}
          confidenceScore={comparison.confidenceScore}
          totalVotes={comparison.totalVotes}
          voteCounts={voteCounts}
          savingsPctRange={savingsPctRange}
          calculatedSavingsPct={calculatedSavingsPct}
          buyLinks={buyLinks}
          lastVerifiedAt={
            comparison.lastVerifiedAt ? comparison.lastVerifiedAt.toISOString() : null
          }
          flaggedOutdated={comparison.flaggedOutdated}
          slug={comparison.slug}
        />

        <DrugFactsPanel
          activeIngredient={comparison.activeIngredient}
          strength={comparison.strength}
          dosageForm={comparison.dosageForm}
          route={comparison.route}
          manufacturer={comparison.fdaGenericDrug?.applicant ?? null}
          allergenNotes={comparison.allergenNotes}
        />

        <section className="space-y-4" aria-label="Real-world reports">
          <h2 className="accent-line text-base font-semibold text-gray-900">
            Real-world reports
          </h2>
          <EvidenceList evidence={evidence} />
          <EvidenceForm comparisonId={comparison.id} />
        </section>

        <section className="card p-6 space-y-5" aria-label="Cast your vote">
          <h2 className="accent-line text-base font-semibold text-gray-900">Your take</h2>
          <VoteButtons
            comparisonId={comparison.id}
            initialVote={userVote}
            initialVoteCounts={voteCounts}
          />
          <VoteBreakdown
            sameQuality={voteCounts.sameQuality}
            closeEnough={voteCounts.closeEnough}
            notWorthIt={voteCounts.notWorthIt}
            totalVotes={comparison.totalVotes}
          />
        </section>

        <RelatedComparisons
          related={related.map((r) => ({
            slug: r.slug,
            brand: r.nameBrandProductName,
            generic: r.genericProductName,
          }))}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run tests**

Run: `npm test`
Expected: passes (old BrandHero/GenericAlternative/QuickFacts tests still pass since we haven't deleted them yet).

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: clean.

- [ ] **Step 4: Manual smoke test — visit three fixtures**

Run: `npm run dev`. Hit:
- A linked Rx comparison (one of the slugs linked in Task A7) — expect `Rx` chip, FDA AB-rated signal, DrugFactsPanel visible
- An OTC pharma comparison with `activeIngredient` set but no FDA link — expect `OTC` chip, same-active-ingredient signal, DrugFactsPanel visible
- A non-pharma comparison — expect no Rx/OTC chip, "not catalogued" signal, DrugFactsPanel hidden

If any render breaks, fix before moving on.

- [ ] **Step 5: Commit**

```bash
git add src/app/compare/[slug]/page.tsx
git commit -m "feat(compare): rewrite page around AnswerCard + DrugFactsPanel"
```

---

### Task C12: Write integration test for comparison page

**Files:**
- Create: `src/app/compare/[slug]/__tests__/page.test.tsx`

Reference spec §"New integration test".

- [ ] **Step 1: Write integration test**

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import ComparisonPage from "../page";

// Hoisted mocks so they take effect before module imports evaluate.
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/seo", () => ({
  getComparisonMetadata: () => ({ title: "test" }),
  getComparisonJsonLd: () => ({}),
}));

const mockFindUnique = vi.fn();
const mockFindMany = vi.fn();
const mockVoteFindUnique = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    productComparison: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      findMany: (...args: unknown[]) => mockFindMany(...args),
    },
    vote: { findUnique: (...args: unknown[]) => mockVoteFindUnique(...args) },
  },
}));

const BASE = {
  id: "cmp-1",
  slug: "x",
  categoryId: "cat-1",
  nameBrandProductName: "Lipitor",
  genericProductName: "Atorvastatin",
  genericPrice: null,
  nameBrandPrice: null,
  verdict: "SAME_QUALITY",
  confidenceScore: 80,
  totalVotes: 10,
  status: "APPROVED",
  lastVerifiedAt: null,
  flaggedOutdated: false,
  allergenNotes: null,
  typicalSavingsPctMin: null,
  typicalSavingsPctMax: null,
  goodRxUrl: null,
  costPlusUrl: null,
  amazonPharmacyUrl: null,
  category: { id: "cat-1", slug: "pharmacy", name: "Pharmacy" },
  votes: [],
  evidence: [],
};

describe("ComparisonPage", () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
    mockFindMany.mockReset().mockResolvedValue([]);
    mockVoteFindUnique.mockReset().mockResolvedValue(null);
  });

  async function renderPage() {
    const ui = await ComparisonPage({ params: Promise.resolve({ slug: "x" }) });
    return render(ui);
  }

  it("renders Rx variant with FDA signal + DrugFactsPanel", async () => {
    mockFindUnique.mockResolvedValue({
      ...BASE,
      isPrescription: true,
      activeIngredient: "ATORVASTATIN CALCIUM",
      strength: "10MG",
      dosageForm: "TABLET",
      route: "ORAL",
      fdaGenericDrug: {
        abRating: "AB",
        applicant: "TEVA",
      },
    });
    await renderPage();
    expect(screen.getByText("Rx")).toBeInTheDocument();
    expect(screen.getByText(/FDA/)).toBeInTheDocument();
    expect(screen.getByText(/AB/)).toBeInTheDocument();
    expect(screen.getByText(/Drug facts/i)).toBeInTheDocument();
    expect(screen.getByText(/ATORVASTATIN CALCIUM/)).toBeInTheDocument();
  });

  it("renders OTC variant with same-ingredient signal, no FDA link", async () => {
    mockFindUnique.mockResolvedValue({
      ...BASE,
      isPrescription: false,
      activeIngredient: "Ibuprofen",
      strength: "200mg",
      dosageForm: "Tablet",
      route: "Oral",
      fdaGenericDrug: null,
    });
    await renderPage();
    expect(screen.getByText("OTC")).toBeInTheDocument();
    expect(screen.getByText(/Ibuprofen/)).toBeInTheDocument();
    expect(screen.getByText(/200mg/)).toBeInTheDocument();
    expect(screen.getByText(/Drug facts/i)).toBeInTheDocument();
  });

  it("renders non-pharma variant: no Rx/OTC chip, DrugFactsPanel hidden, unknown signal", async () => {
    mockFindUnique.mockResolvedValue({
      ...BASE,
      isPrescription: null,
      activeIngredient: null,
      strength: null,
      dosageForm: null,
      route: null,
      fdaGenericDrug: null,
    });
    await renderPage();
    expect(screen.queryByText("Rx")).not.toBeInTheDocument();
    expect(screen.queryByText("OTC")).not.toBeInTheDocument();
    expect(screen.queryByText(/Drug facts/i)).not.toBeInTheDocument();
    expect(screen.getByText(/not catalogued/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — confirm pass (implementation already done in C11)**

Run: `npm test -- src/app/compare/[slug]/__tests__/page.test.tsx`
Expected: all 3 pass. If any fail, diagnose whether it's a page bug or a mock fidelity issue.

- [ ] **Step 3: Commit**

```bash
git add src/app/compare/[slug]/__tests__/page.test.tsx
git commit -m "test(compare): add integration test covering Rx/OTC/non-pharma variants"
```

---

### Task C13: Delete retired components + their tests

**Files:**
- Delete: `src/components/comparison/BrandHero.tsx`
- Delete: `src/components/comparison/GenericAlternative.tsx`
- Delete: `src/components/comparison/QuickFacts.tsx`
- Delete: `src/components/comparison/__tests__/BrandHero.test.tsx`
- Delete: `src/components/comparison/__tests__/GenericAlternative.test.tsx`
- Delete: `src/components/comparison/__tests__/QuickFacts.test.tsx`

- [ ] **Step 1: Verify no source file imports them**

Run:
```bash
grep -rn "BrandHero\|GenericAlternative\|QuickFacts" src/ --include="*.tsx" --include="*.ts"
```
Expected: zero matches (the page was rewritten in C11). If any non-test match, fix that first.

- [ ] **Step 2: Delete files**

```bash
rm src/components/comparison/BrandHero.tsx
rm src/components/comparison/GenericAlternative.tsx
rm src/components/comparison/QuickFacts.tsx
rm src/components/comparison/__tests__/BrandHero.test.tsx
rm src/components/comparison/__tests__/GenericAlternative.test.tsx
rm src/components/comparison/__tests__/QuickFacts.test.tsx
```

- [ ] **Step 3: Run full test suite**

Run: `npm test`
Expected: all tests pass. Test count should be roughly unchanged or slightly higher vs pre-Phase C (we added ~25 new tests, deleted ~10).

- [ ] **Step 4: Run build**

Run: `npm run build`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "refactor(compare): delete retired BrandHero/GenericAlternative/QuickFacts components"
```

---

**End of Phase C.** Phase C exit: new comparison page live, all three variants (Rx, OTC, non-pharma) render correctly, old components deleted, tests green.

---

# Phase D — Homepage + Category De-Emphasis

**Phase goal:** Put pharma forward on homepage and categories index. Non-pharma remains visible but below a "More categories" divider. No new components — just query filters + layout tweaks.

**Phase exit criteria:** Homepage "Trending" + "Featured" show pharma-first; `/categories` index has pharma above the fold and others in a collapsed/clearly-separated "More categories" section.

---

### Task D1: Identify pharma category slugs constant

**Files:**
- Create: `src/lib/pharma.ts`

- [ ] **Step 1: Implement**

Create `src/lib/pharma.ts`:

```typescript
/**
 * Slugs treated as "pharma" for homepage/category prioritization.
 * Source of truth — update here when category taxonomy changes.
 */
export const PHARMA_CATEGORY_SLUGS = ["pharmacy", "health"] as const;

export function isPharmaCategory(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (PHARMA_CATEGORY_SLUGS as readonly string[]).includes(slug);
}
```

- [ ] **Step 2: Verify slugs match production**

Open Prisma Studio → `Category` table → confirm `pharmacy` and/or `health` slugs exist. If production uses different names, adjust the constant.

- [ ] **Step 3: Commit**

```bash
git add src/lib/pharma.ts
git commit -m "feat(pharma): add PHARMA_CATEGORY_SLUGS constant + helper"
```

---

### Task D2: Filter homepage Trending to pharma-first

**Files:**
- Modify: `src/app/page.tsx` (homepage — locate it first)
- Potentially modify: `src/components/home/TrendingSection.tsx`

- [ ] **Step 1: Find where Trending is queried**

Run:
```bash
grep -n "Trending\|totalVotes.*desc\|ProductComparison\.findMany" src/app/page.tsx src/components/home/*.tsx
```
Note the file + function that fetches trending comparisons.

- [ ] **Step 2: Scope the query to pharma**

In that query, add a `where.category.slug.in: [...PHARMA_CATEGORY_SLUGS]` filter. Import the constant from `@/lib/pharma`. Example:

```typescript
import { PHARMA_CATEGORY_SLUGS } from "@/lib/pharma";

const trending = await prisma.productComparison.findMany({
  where: {
    status: "APPROVED",
    category: { slug: { in: [...PHARMA_CATEGORY_SLUGS] } },
  },
  orderBy: { totalVotes: "desc" },
  take: 6,
  // ...
});
```

- [ ] **Step 3: Run build + dev**

Run: `npm run dev` → visit `/` → confirm trending section shows pharma only.

- [ ] **Step 4: Commit**

```bash
git add src/app/page.tsx src/components/home/
git commit -m "feat(home): scope Trending section to pharma categories"
```

---

### Task D3: Restructure `/categories` index — pharma above, others below divider

**Files:**
- Modify: `src/app/categories/page.tsx`
- Possibly modify: `src/components/category/CategoryGrid.tsx`

- [ ] **Step 1: Read current layout**

Open `src/app/categories/page.tsx` and understand how categories are fetched + rendered.

- [ ] **Step 2: Split categories into pharma + other**

Rewrite the page's rendering block roughly as:

```tsx
import { PHARMA_CATEGORY_SLUGS } from "@/lib/pharma";

// ...existing fetch of all categories...
const pharmaCategories = categories.filter((c) =>
  (PHARMA_CATEGORY_SLUGS as readonly string[]).includes(c.slug),
);
const otherCategories = categories.filter(
  (c) => !(PHARMA_CATEGORY_SLUGS as readonly string[]).includes(c.slug),
);

return (
  <div className="mx-auto max-w-6xl px-4 py-12 space-y-12">
    <section aria-label="Featured categories" className="space-y-4">
      <h1 className="accent-line text-2xl font-semibold">Pharmacy</h1>
      <CategoryGrid categories={pharmaCategories} />
    </section>

    {otherCategories.length > 0 && (
      <>
        <div className="gradient-divider" />
        <section aria-label="More categories" className="space-y-4 opacity-90">
          <h2 className="text-lg font-semibold text-gray-500">More categories</h2>
          <CategoryGrid categories={otherCategories} />
        </section>
      </>
    )}
  </div>
);
```

Exact tags/classes depend on the current file; preserve any wrapping containers that exist.

- [ ] **Step 3: Smoke test**

Run: `npm run dev` → `/categories` → verify pharma on top, others below divider, still clickable.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add src/app/categories/page.tsx src/components/category/
git commit -m "feat(categories): feature pharma above divider; others de-emphasized below"
```

---

### Task D4: Featured-section copy tweak (optional polish)

**Files:**
- Modify: `src/app/page.tsx` (or wherever the hero copy lives)

- [ ] **Step 1: Update hero copy**

If the homepage hero currently says something generic like "Should you buy the generic?", tighten to emphasize pharma test case. Example:

```tsx
<h1>Is the generic actually the same?</h1>
<p>Deep coverage of OTC and prescription drugs. Community evidence plus FDA data — no spin.</p>
```

Keep existing font utilities. This is a copy change only.

- [ ] **Step 2: Commit**

```bash
git add src/app/page.tsx
git commit -m "feat(home): tighten hero copy to emphasize pharma focus"
```

---

**End of Phase D.** Phase D exit: homepage + categories index emphasize pharma without hiding non-pharma.

---

# Phase E — Affiliate Buy Buttons (data entry)

**Phase goal:** Curate outbound affiliate URLs + savings ranges for ~20–30 top pharma comparisons. This phase is mostly a data-entry task that uses the existing `BuyButton` + `SavingsRow` already built in Phase C.

**Phase exit criteria:** At least 20 pharma comparisons have non-null `goodRxUrl`, `typicalSavingsPctMin`, `typicalSavingsPctMax`. Affiliate UTM tracking verified in network tab.

---

### Task E1: Curate affiliate URLs + savings ranges for top pharma

**Manual data-entry step.**

- [ ] **Step 1: Pick top 20–30 pharma comparisons**

Query:
```sql
SELECT slug, "genericProductName", "nameBrandProductName", "totalVotes"
FROM "ProductComparison"
WHERE "isPrescription" IS NOT NULL AND status = 'APPROVED'
ORDER BY "totalVotes" DESC
LIMIT 30;
```
(Run via Prisma Studio raw SQL tab or psql.)

- [ ] **Step 2: For each, find the GoodRx URL**

Go to https://www.goodrx.com → search the brand/generic → copy the canonical URL. If an affiliate program is enrolled (via Impact etc.), use the affiliate-tracked URL; otherwise the raw URL — UTM gets appended by our `BuyButton`.

- [ ] **Step 3: Find Cost Plus Drugs URL (Rx only)**

Go to https://costplusdrugs.com → search the generic → copy URL. Often only available for common Rx generics (atorvastatin, sertraline, escitalopram, etc.). Leave null for OTC + anything not stocked.

- [ ] **Step 4: Find Amazon Pharmacy URL (optional)**

https://pharmacy.amazon.com → search → copy. Skip if not obviously available.

- [ ] **Step 5: Estimate savings range**

For each comparison, look at typical brand vs generic prices on the sources above. Pick conservative min/max (e.g., Lipitor vs generic atorvastatin → 70/90). Leave null if uncertain.

- [ ] **Step 6: Enter via Prisma Studio**

Open Prisma Studio → edit each row's `goodRxUrl`, `costPlusUrl`, `amazonPharmacyUrl`, `typicalSavingsPctMin`, `typicalSavingsPctMax`. Save.

- [ ] **Step 7: Spot-check live**

Visit 2–3 of the updated comparison pages → click a Buy button → verify it opens in new tab with `utm_source=genericornot`.

**Commit:** none — data edits via Prisma Studio don't touch the repo.

---

**End of Phase E.** Phase E exit: top pharma comparisons monetized. `BuyButton` verified live.

---

# Phase F — Seed Content Expansion

**Phase goal:** Ensure pharma is "properly fleshed out" with at least 30 comparisons covering common OTC + Rx categories. Start with an audit to know where we stand.

**Phase exit criteria:** ≥30 pharma comparisons exist in production with pharma fields populated; at least 15 of those have `fdaGenericDrugId` linked.

---

### Task F1: Audit current pharma coverage

**Manual step — sets Phase F target.**

- [ ] **Step 1: Count current pharma rows**

Run (via Prisma Studio raw SQL):
```sql
SELECT COUNT(*) FROM "ProductComparison"
WHERE status='APPROVED'
  AND category_id IN (SELECT id FROM "Category" WHERE slug IN ('pharmacy','health'));
```
Record current count. Plan spec says "seed has ~5 pharma rows?" — confirm or correct.

- [ ] **Step 2: Compute gap**

Target = 30. Gap = 30 − current_count. Record as `F1_GAP = N` in a scratch note for reference in subsequent F2/F3 tasks.

- [ ] **Step 3: Decide buckets**

Ensure the new rows distribute across:
- OTC pain relievers (acetaminophen, ibuprofen, naproxen, aspirin)
- OTC allergy (loratadine, cetirizine, fexofenadine, diphenhydramine)
- OTC acid reducers (omeprazole, famotidine, ranitidine alt)
- Rx statins (atorvastatin, simvastatin, rosuvastatin, pravastatin)
- Rx SSRIs/SNRIs (sertraline, fluoxetine, escitalopram, duloxetine)
- Rx thyroid (levothyroxine)
- Rx PPIs (esomeprazole, pantoprazole)
- Rx metformin
- Rx lisinopril + amlodipine

Adjust buckets per actual gap; don't force 30 if 25 covers the list well.

**Commit:** none.

---

### Task F2: Write additive seed script

**Files:**
- Create: `prisma/add-pharma-seed.ts`

This script is **additive** — uses upsert on `slug` to avoid wiping existing data.

- [ ] **Step 1: Implement**

Create `prisma/add-pharma-seed.ts`:

```typescript
/**
 * Additive pharma seed. Idempotent — safe to re-run.
 *
 * Run: npx tsx prisma/add-pharma-seed.ts
 */
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

type SeedRow = {
  slug: string;
  nameBrandProductName: string;
  nameBrand: string;
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  categorySlug: string;
  activeIngredient: string;
  strength: string;
  dosageForm: string;
  route: string;
  isPrescription: boolean;
  allergenNotes?: string;
};

// TODO: expand to F1_GAP rows covering the buckets in Task F1 Step 3.
// Starter list (fill in / expand as needed):
const ROWS: SeedRow[] = [
  {
    slug: "advil-vs-kirkland-ibuprofen-200mg",
    nameBrandProductName: "Advil 200mg",
    nameBrand: "Advil",
    genericProductName: "Kirkland Signature Ibuprofen 200mg",
    genericBrand: "Kirkland Signature",
    genericStore: "Costco",
    categorySlug: "pharmacy",
    activeIngredient: "Ibuprofen",
    strength: "200mg",
    dosageForm: "Tablet",
    route: "Oral",
    isPrescription: false,
  },
  {
    slug: "tylenol-vs-kirkland-acetaminophen-500mg",
    nameBrandProductName: "Tylenol Extra Strength 500mg",
    nameBrand: "Tylenol",
    genericProductName: "Kirkland Signature Acetaminophen 500mg",
    genericBrand: "Kirkland Signature",
    genericStore: "Costco",
    categorySlug: "pharmacy",
    activeIngredient: "Acetaminophen",
    strength: "500mg",
    dosageForm: "Tablet",
    route: "Oral",
    isPrescription: false,
  },
  {
    slug: "claritin-vs-costco-loratadine-10mg",
    nameBrandProductName: "Claritin 10mg",
    nameBrand: "Claritin",
    genericProductName: "Kirkland Signature Loratadine 10mg",
    genericBrand: "Kirkland Signature",
    genericStore: "Costco",
    categorySlug: "pharmacy",
    activeIngredient: "Loratadine",
    strength: "10mg",
    dosageForm: "Tablet",
    route: "Oral",
    isPrescription: false,
  },
  // ... add more to reach F1_GAP count
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL not set");
  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });

  for (const row of ROWS) {
    const category = await prisma.category.findUnique({
      where: { slug: row.categorySlug },
      select: { id: true },
    });
    if (!category) {
      console.warn(`Skipping ${row.slug}: category '${row.categorySlug}' not found`);
      continue;
    }
    await prisma.productComparison.upsert({
      where: { slug: row.slug },
      update: {
        activeIngredient: row.activeIngredient,
        strength: row.strength,
        dosageForm: row.dosageForm,
        route: row.route,
        isPrescription: row.isPrescription,
        allergenNotes: row.allergenNotes ?? null,
      },
      create: {
        slug: row.slug,
        nameBrandProductName: row.nameBrandProductName,
        nameBrand: row.nameBrand,
        genericProductName: row.genericProductName,
        genericBrand: row.genericBrand,
        genericStore: row.genericStore,
        categoryId: category.id,
        status: "APPROVED",
        verdict: "PENDING",
        activeIngredient: row.activeIngredient,
        strength: row.strength,
        dosageForm: row.dosageForm,
        route: row.route,
        isPrescription: row.isPrescription,
        allergenNotes: row.allergenNotes ?? null,
      },
    });
    console.log(`upserted ${row.slug}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Expand ROWS to fill F1_GAP**

Add rows covering the buckets identified in F1. Each row follows the same shape.

- [ ] **Step 3: Run locally**

Run: `npx tsx prisma/add-pharma-seed.ts`
Expected: upserts report success for each row.

- [ ] **Step 4: Spot-check**

Open Prisma Studio → filter ProductComparison where `isPrescription IS NOT NULL` → confirm new rows visible with pharma fields populated.

- [ ] **Step 5: Run against prod**

Point `.env DATABASE_URL` at production; re-run script; restore `.env`.

- [ ] **Step 6: Commit**

```bash
git add prisma/add-pharma-seed.ts
git commit -m "feat(seed): add additive pharma seed script + rows"
```

---

### Task F3: Link new rows to FdaDrug

**Manual step — uses `scripts/link-fda.ts` from A5.**

- [ ] **Step 1: Run link-fda for each Rx row from F2**

Loop:
```
npx tsx scripts/link-fda.ts <slug>
```

Skip OTC rows (rarely in Orange Book). Target: ≥15 Rx slugs linked total (combining Phase A + Phase F links).

- [ ] **Step 2: Verify count**

Via Prisma Studio: filter ProductComparison where `fdaGenericDrugId IS NOT NULL`. Confirm ≥15 rows.

**Commit:** none.

---

**End of Phase F.** Phase F exit: pharma now "properly fleshed out".

---

# Final Verification Checklist

Run before announcing Phase F done:

- [ ] `npm test` — all tests pass (expect ~370+, up from 349)
- [ ] `npm run build` — clean
- [ ] Manual smoke test, production (or Vercel preview), in incognito:
  - Linked Rx comparison renders with FDA signal + chosen buy button → click opens new tab with utm_source=genericornot
  - OTC comparison renders with same-ingredient signal
  - Non-pharma comparison renders with "not catalogued" signal, no DrugFactsPanel
  - Homepage Trending shows pharma-first
  - `/categories` index shows pharma section above divider, others below
- [ ] No `glass` references remain in code (`grep -rn "glass" src/` returns only intended mentions, if any)
- [ ] Old `BrandHero.tsx`, `GenericAlternative.tsx`, `QuickFacts.tsx` and their tests are gone
- [ ] FDA data in production: `SELECT COUNT(*) FROM "FdaDrug"` ≥ 30000
- [ ] Linked comparisons in production: `SELECT COUNT(*) FROM "ProductComparison" WHERE "fdaGenericDrugId" IS NOT NULL` ≥ 15

---

# Notes for the Executing Agent

- **Do not skip TDD steps.** The red→green discipline catches spec ambiguity early.
- **Prefer a single commit per task.** If a task grows to multiple conceptual changes, split it.
- **If you find the spec wrong**, stop and ask before improvising. The spec is the contract.
- **If a test depends on seed data you can't mock**, prefer rewriting the test to mock Prisma rather than relying on DB state.
- **Windows note:** Commands use `sed` — if on pure Windows without WSL, do the replacements via an editor's project-wide replace. The `rm` commands work in PowerShell too (`Remove-Item`) but Bash form is fine in Git Bash / WSL.
- **Never `--no-verify` a commit hook** unless the user explicitly asks. Hooks exist because `npm test` must pass.
- **Don't touch** `src/lib/auth.ts`, `src/components/layout/Footer.tsx`, or anything in `src/app/api/` — scope creep. This plan is strictly pharma + comparison-page + visual-tokens.
