# Pharma Focus & Modern Product Page — Design Spec

**Date:** 2026-04-20
**Status:** Approved (brainstorming complete)
**Approach:** "Deep pharma: authoritative + polish" (Approach 1 of 3)

## Context

GenericOrNot launched with 8 flat categories and 120 comparisons spread thin across everything from olive oil to razor blades. The current product page is serviceable (2-column layout, verdict badge, vote buttons, evidence list) but doesn't give the user a strong reason to trust the answer or convert on a purchase.

This spec narrows focus to **pharmaceuticals (OTC + Rx)** as a test case. Pharma is chosen because it's the canonical "is the generic the same?" question: FDA publishes bioequivalence ratings (AB ratings) for Rx generics in the free public Orange Book, and the savings are large and concrete (often 60–90% off brand). Pharma is also high-stakes — people switching meds want authority, not just community vibes — which forces us to build the data moat we'd eventually want sitewide.

Pharma is explicitly a **test case**, not a permanent pivot. The visual system, component contracts, and schema changes are designed to generalize. Once pharma is "properly fleshed out," other categories (razors, condiments, baby formula, etc.) return using the same chassis.

## Goals

1. **Pharma-specific data model** backed by FDA Orange Book data, so the site can claim authoritative AB-rating equivalence for Rx generics
2. **New comparison page template** (Linear/Vercel/Stripe aesthetic) that answers the shopper's question above the fold with parallel "Scientific" + "Real-world" signals and a concrete savings callout
3. **Affiliate monetization path** from day one (outbound buy buttons to GoodRx / Mark Cuban Cost Plus / Amazon Pharmacy)
4. **Graceful degradation** for non-pharma comparisons — the new template renders them with empty pharma sections hidden
5. **Generalizable chassis** — when other categories return, the same components and tokens work without pharma-specific coupling

## Non-Goals (explicit YAGNI)

- **Inactive Ingredient Database import** — that's a separate messy FDA file; freeform `allergenNotes` text instead
- **OTC Monograph Database import** — OTC drugs aren't in Orange Book; OTC scientific signal uses admin-entered `activeIngredient` + `strength` fields directly
- **Live pharmacy pricing** — no scraping GoodRx (ToS violation + lawsuit risk); we use structured savings ranges + outbound links
- **Admin UI for FDA linking** — CLI script only for v1 (`scripts/link-fda.ts`); build a UI only if volume exceeds ~50 links
- **Automated fuzzy matcher between comparisons and FDA entries** — manual CLI-assisted linking for v1
- **Feature flags on the new page template** — unnecessary; null pharma fields hide sections gracefully
- **Visual regression testing (Percy/Chromatic)** — manual smoke test only
- **End-to-end browser tests (Playwright)** — integration tests cover the component graph

## Scope Decisions (from brainstorming)

| Decision | Choice | Why |
|---|---|---|
| Pharma scope | OTC + Rx | OTC brings casual-shopper traffic; Rx brings the authoritative data moat |
| Page's primary job | Hybrid: trust + savings in a single "answer card" | People don't switch meds without BOTH answers |
| Pricing data source | Manual savings ranges + outbound affiliate links; Phase 2 adds Cost Plus catalog | Avoids GoodRx scraping legal risk; monetizable day one |
| Visual direction | Linear/Vercel/Stripe craft, GoodRx-level info density, brand DNA preserved | Pharma needs to be scannable at the pharmacy counter; must generalize past pharma |
| Non-pharma fate | Visible but de-emphasized | Site would look tiny if we hid 115/120 comparisons |
| Voting model | Parallel signals: Scientific (FDA / ingredient) + Real-world (community vote) | FDA answers the regulatory question; community answers the lived-experience question; conflict between them is a feature, not a bug |

## Data Model

### New model: `FdaDrug`

Source of truth for FDA Orange Book data. One row per approved drug product.

```prisma
model FdaDrug {
  id               String    @id @default(uuid())
  applNo           String    // e.g., "019857"
  productNo        String    // e.g., "001"
  activeIngredient String    // "ATORVASTATIN CALCIUM"
  strength         String    // "10MG"
  dosageForm       String    // "TABLET"
  route            String    // "ORAL"
  teCode           String?   // therapeutic equivalence: "AB", "AB1", "AB2", "BC"...
  abRating         String?   // derived: stripped of numeric suffix ("AB1" -> "AB")
  rld              Boolean   @default(false)  // Reference Listed Drug (the brand)
  applicant        String    // manufacturer: "PFIZER", "TEVA"...
  tradeName        String?   // "LIPITOR" (brands only)
  marketingStatus  String    // "Prescription" | "OTC" | "Discontinued"
  approvalDate     DateTime?
  updatedAt        DateTime  @updatedAt

  comparisons ProductComparison[]

  @@unique([applNo, productNo])
  @@index([activeIngredient, strength])
  @@index([tradeName])
}
```

### Extensions to `ProductComparison`

All nullable; non-pharma ignores them.

```prisma
// Pharma identity
activeIngredient     String?      // "Ibuprofen"
strength             String?      // "200mg"
dosageForm           String?      // "tablet" | "capsule" | "liquid"
route                String?      // "oral" | "topical"
isPrescription       Boolean?     // true=Rx, false=OTC, null=not pharma

// FDA linkage (points at the generic's row; AB rating lives on FdaDrug)
fdaGenericDrugId     String?
fdaGenericDrug       FdaDrug?     @relation(fields: [fdaGenericDrugId], references: [id])

// Outbound affiliate URLs (any/all may be null)
goodRxUrl            String?
costPlusUrl          String?
amazonPharmacyUrl    String?

// Manually-curated savings range (fallback when no live price)
typicalSavingsPctMin Int?         // 40
typicalSavingsPctMax Int?         // 85

// Freeform allergen/ingredient notes (v1 freeform; v2 structured)
allergenNotes        String?
```

### Schema decisions considered and rejected

- **Separate `Drug` entity abstracted from brand + generic.** Too speculative. Once we know which pharma fields generalize to non-pharma, we can refactor with evidence.
- **Structured `InactiveIngredient` table.** FDA's Inactive Ingredient Database is a separate messy file. Defer.
- **Two-sided FDA link (both brand + generic).** Not needed — the generic's TE code tells you bioequivalence to the brand.
- **Denormalized `abRating` cache on `ProductComparison`.** Would require cache invalidation on monthly FDA refresh. One extra JOIN per comparison page load is cheaper.
- **JSON `pharmaAttributes` blob.** Loses type safety, makes filtering (e.g., "show all AB-rated Rx") painful.

## Components & Page Layout

### New page hierarchy (single centered column, 720–960px max)

```
/compare/[slug]
├── Breadcrumb             (Pharmacy → OTC Pain Relievers → this comparison)
├── AnswerCard             ← above the fold
│   ├── Title row: brand vs generic + [Rx] or [OTC] badge
│   ├── Two parallel signals side-by-side:
│   │   • Scientific Signal  (FDA AB-rated / same-ingredient / unknown)
│   │   • Real-World Signal  (verdict chip + top vote % + vote count)
│   ├── SavingsRow: "~60–80% cheaper" + up to 3 buy buttons
│   └── Footer: last-verified date + flag-as-outdated
├── DrugFactsPanel         (pharma only — hidden if activeIngredient null)
│   • Active ingredient + strength + form + route + manufacturer
│   • Allergen notes (freeform)
├── RealWorldReports       (renamed "Evidence" in UI; same data)
│   • Existing list, restyled; confidence tier legend; "Add your experience" CTA
├── VoteSection            (inline, not sticky)
│   • VoteButtons + VoteBreakdown
└── RelatedComparisons     ("Other atorvastatin brands" / related)
```

**Layout change:** dropping the 2-column sidebar. Rationale — AnswerCard IS the answer; a sticky sidebar competes for attention. Single column matches Stripe/Vercel craft. Risk: less vote visibility. Mitigation: a small "↓ Vote" pill in the sticky page header on desktop (deferable to v2).

### Component contracts

```typescript
type AnswerCardProps = {
  brandName: string;
  genericName: string;
  drugClass: "rx" | "otc" | null;
  scientificSignal: ScientificSignal;       // discriminated union below
  verdict: Verdict;
  confidenceScore: number;
  totalVotes: number;
  voteCounts: { sameQuality: number; closeEnough: number; notWorthIt: number };
  savingsPctRange: { min: number; max: number } | null;
  calculatedSavingsPct: number | null;
  buyLinks: { goodRx?: string; costPlus?: string; amazonPharmacy?: string };
  lastVerifiedAt: string | null;
  flaggedOutdated: boolean;
  slug: string;
};

type ScientificSignal =
  | { kind: "fda-ab-rated"; abRating: string; applicant: string }    // Rx
  | { kind: "same-active-ingredient"; activeIngredient: string; strength: string }  // OTC
  | { kind: "unknown" };                                              // non-pharma / missing
```

### Components retired or refactored

| Current | Fate |
|---|---|
| `BrandHero.tsx` | **deleted** — absorbed into `AnswerCard` |
| `GenericAlternative.tsx` | **deleted** — absorbed into `AnswerCard` |
| `QuickFacts.tsx` | **refactored** → `DrugFactsPanel.tsx` |
| `VerdictBadge.tsx` | kept, restyled (tighter) |
| `VoteButtons.tsx`, `VoteBreakdown.tsx` | kept, restyled (tighter) |
| `EvidenceList.tsx` | kept; UI label renamed to "Real-world reports" (component name unchanged) |
| `FreshnessIndicator.tsx`, `FlagOutdatedButton.tsx` | kept, moved into `AnswerCard` footer |

### New components

`AnswerCard`, `ScientificSignalBadge`, `RealWorldSignalBadge`, `SavingsRow`, `BuyButton`, `DrugFactsPanel`, `RxOtcBadge`, `Breadcrumb`, `RelatedComparisons`.

### Non-pharma fallback

Same `AnswerCard` component. For non-pharma:
- Rx/OTC badge hidden
- `scientificSignal.kind === "unknown"` → neutral chip "Active ingredients not catalogued" (or hidden — decide in implementation based on visual fit)
- `DrugFactsPanel` hidden
- `SavingsRow` hidden unless buy links OR both prices set
- Everything else renders identically

## FDA Orange Book Import

### File structure

```
prisma/
  import-orange-book.ts         # CLI: npx tsx prisma/import-orange-book.ts [--fetch] [path]
  orange-book-parser.ts         # pure fn: parseOrangeBookRow(line) -> FdaDrugRecord | null
  __tests__/
    orange-book-parser.test.ts
scripts/
  link-fda.ts                   # CLI: interactive fuzzy-match + link a comparison
```

### Parser notes

- Pipe-delimited; first row is header
- `TE_Code` stored raw; `abRating` computed by stripping numeric suffix ("AB1" → "AB")
- `Approval_Date` literal "Approved Prior to Jan 1, 1982" → `null`
- `Type` field maps to `marketingStatus`: "RX" | "OTC" | "DISCN"
- Combo drugs with multi-ingredient rows: parse as-is, store full string
- Malformed rows (wrong column count): log line number, skip, continue

### Import flow

1. Read `products.txt` line-by-line (header first)
2. For each row, call pure parser
3. Batch upserts in chunks of 100 on `(applNo, productNo)`
4. Log summary: inserted / updated / skipped-malformed / total
5. Idempotent — safe to re-run monthly

### Linking comparisons to FDA entries (CLI-only in v1)

```bash
npx tsx scripts/link-fda.ts lipitor-vs-atorvastatin
```

Loads comparison → queries `FdaDrug` where `activeIngredient` fuzzy-matches + `strength` matches → prints ranked candidates → admin picks one → updates `comparison.fdaGenericDrugId`.

### Refresh strategy

FDA publishes monthly zip. No caching of `abRating` on `ProductComparison` — always read through relation. One extra JOIN per comparison page query (negligible on Neon, ~5ms). Zero cache-invalidation logic on refresh.

### OTC limitation

Most OTC drugs aren't in Orange Book (they're in the OTC Monograph Database, out of scope). Consequence:

- **Rx comparison**: `fdaGenericDrugId` set → `scientificSignal.kind = "fda-ab-rated"`
- **OTC comparison**: `fdaGenericDrugId` null → `scientificSignal.kind = "same-active-ingredient"`, driven by admin-entered `activeIngredient` + `strength` matching between brand and generic sides

## Visual System

Target: Linear/Vercel/Stripe craft, GoodRx-density, brand DNA (navy, Instrument Serif italic "Or", editorial footer voice) preserved.

### Typography (tighter)

| | Current | New |
|---|---|---|
| H1 | ~48px, loose | 40px, `-0.02em` tracking, line-height 1.05 |
| H2 | ~32px | 24px bold, `-0.01em` tracking |
| H3 | ~20px | 16px semibold |
| Body | 16px | 15px, line-height 1.55 |
| Caption | 13px | 12px, `0.01em` tracking |

DM Sans everywhere; Instrument Serif italic reserved for the "Or" logo flourish + max one pull-quote per page.

### Spacing (4px grid)

New scale: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96.
- Card padding: 24px (was 32–40)
- Section vertical gap: 48px mobile / 64px desktop (was 80–96)

### Cards

- Default radius: `rounded-xl` (12px) — was `rounded-2xl` (16px)
- Rename `glass` utility → `card`:
  ```css
  @utility card {
    background: #ffffff;
    border: 1px solid var(--gray-200);
    border-radius: 12px;
    box-shadow: 0 1px 2px rgba(13, 27, 74, 0.04);
  }
  ```
- New `card-elevated` for `AnswerCard`: subtle top-to-bottom gradient (`#fafafa → #ffffff`) and slightly larger shadow
- Hover: `translateY(-1px)` + shadow bump, 150ms ease-out

### Colors

- Navy `#0d1b4a` primary — unchanged
- Background `#fafaf8` — unchanged
- Verdict: `emerald-600` / `amber-500` / `red-600` (slightly less saturated than before)
- **New**: scientific accent `blue-700` — FDA chip, "Scientific signal" label, FDA.gov links
- **New**: neutral chip `gray-100` bg / `gray-700` text — Rx / OTC / category tags

### New utilities

- `card`, `card-elevated`
- `chip` — small rounded pill, 10px×4px padding, 12px font
- `stat-large` — 48px tabular-nums, -0.02em tracking (hero "60–80%" stat)
- `stat-medium` — 24px tabular-nums (secondary stats)
- `gradient-card-top` — helper for `card-elevated`

### Motion

- Keep existing `animate-fade-up` + delay variants
- Remove anything longer than 200ms or auto-animating after load
- Button/card hover: 150ms ease-out, translateY(-1px) + shadow change

### Kept unchanged (brand DNA)

Navy `#0d1b4a`, Instrument Serif italic "Or" in logo, warm off-white `#fafaf8`, footer editorial voice, `accent-line` + `gradient-divider` utilities.

### Removed / renamed

- `glass` → `card` (find-replace + manual review across ~30 component files)
- Most `rounded-2xl` → `rounded-xl` (case-by-case; some hero elements keep 16px)

## Rollout (6 Phases)

Each phase is independently committable. Graceful degradation means no feature flags needed — new page template renders any comparison, empty pharma fields hide their sections.

### Phase A — Schema + FDA import *(no user-visible change)*

1. Add `FdaDrug` model + pharma fields on `ProductComparison` via `prisma db push`
2. Build parser + importer + unit tests
3. Run importer on local DB → spot-check known drugs (Lipitor, ibuprofen)
4. Run importer on production Neon DB
5. Write `scripts/link-fda.ts`
6. Backfill pharma fields on existing pharma comparisons via one-off script
7. Link 5–10 priority Rx pharma comparisons to `FdaDrug` rows as smoke test

### Phase B — Visual system refactor *(site-wide, subtle)*

1. Add new utilities to `globals.css`
2. Update spacing/type tokens
3. Rename `glass` → `card` sitewide
4. Visual smoke-test all 14 pages
5. Fix any spots where tighter spacing breaks layout

### Phase C — New comparison page

1. Build new components (`AnswerCard`, `ScientificSignalBadge`, `RealWorldSignalBadge`, `SavingsRow`, `BuyButton`, `DrugFactsPanel`, `RxOtcBadge`, `Breadcrumb`, `RelatedComparisons`)
2. Rewrite `src/app/compare/[slug]/page.tsx`
3. Delete `BrandHero.tsx`, `GenericAlternative.tsx` + their tests
4. Refactor `QuickFacts.tsx` → `DrugFactsPanel.tsx`
5. Restyle kept components to match new tokens
6. Verify non-pharma fallback rendering

### Phase D — Homepage + category de-emphasis

1. Homepage: "Trending" + "Featured" filtered to pharma category
2. Category page: pharma featured at top; others in collapsed "More categories" panel
3. Navbar: no change (search reaches everything)
4. `/categories` index: pharma prominent; others below a "More categories" divider

### Phase E — Affiliate buy buttons

1. `BuyButton` with `rel="nofollow sponsored"` + `utm_source=genericornot`
2. Curate `goodRxUrl`, `costPlusUrl`, `amazonPharmacyUrl` for top 20–30 pharma comparisons (admin task)
3. Curate `typicalSavingsPctMin/Max` ranges for same set

### Phase F — Seed content expansion

1. Audit current pharma coverage (seed has ~5 pharma rows?); need 30+ for "properly fleshed out"
2. Add seed for top OTC (pain relievers, allergy, acid reducers) + common Rx (statins, SSRIs, thyroid, PPIs, metformin)
3. Each new seed row gets pharma fields populated + FDA link where applicable
4. Use additive `add-pharma-seed.ts` script to avoid wiping existing data

### Rollback

Each phase is 1–3 commits. If Phase C breaks, revert that range; A + B remain. Schema additions are non-breaking (all fields nullable).

## Testing

### New unit tests

| File | Covers |
|---|---|
| `prisma/__tests__/orange-book-parser.test.ts` | Valid row, malformed row, 1982 date, empty TE code, combo-ingredient, Rx/OTC/DISCN |
| `src/components/comparison/__tests__/AnswerCard.test.tsx` | Rx, OTC, non-pharma variants; with/without buy links; with/without savings |
| `ScientificSignalBadge.test.tsx` | All three discriminated-union states |
| `RealWorldSignalBadge.test.tsx` | Verdict chip + percent + PENDING |
| `SavingsRow.test.tsx` | Range vs calculated %; hidden when no data; buy button render |
| `BuyButton.test.tsx` | `rel="nofollow sponsored"`; UTM params; provider label/icon |
| `DrugFactsPanel.test.tsx` | Full data; hidden when activeIngredient null; markdown escape on allergen notes |

### New integration test

`src/app/compare/[slug]/__tests__/page.test.tsx` — mock Prisma, render three fixtures (Rx-with-FDA, OTC-no-FDA, non-pharma), assert per-variant visibility.

### Tests deleted / updated

- Delete: `BrandHero.test.tsx`, `GenericAlternative.test.tsx`
- Update: `QuickFacts.test.tsx` → `DrugFactsPanel.test.tsx`; any test asserting on 2-column sidebar
- Unchanged: vote, evidence, verdict, search, slug, rate-limit, admin, SEO

### Target test count

Currently 340. Expect net ~+25 after Phase C.

## Error Handling

| Surface | Failure mode | Behavior |
|---|---|---|
| Orange Book parser | Malformed row | Log `line N: skipped (reason)`, continue |
| Orange Book parser | Unknown TE code | Store raw, leave `abRating` null |
| Importer | Network failure on `--fetch` | Retry 3x, exit 1 |
| Importer | Batch DB write failure | Abort batch, log, continue next batch |
| Importer | Empty / missing file | Exit 1 with actionable message |
| Comparison page | `fdaGenericDrug` relation fails | Fallback `scientificSignal.kind = "unknown"` |
| `BuyButton` | Invalid URL | Don't render that button (fail silent) |
| `AnswerCard` | Missing price data | Hide `SavingsRow` |
| `AnswerCard` | Missing vote data | Show PENDING (existing behavior) |

## Accessibility

- All chips use `<span>` with semantic text — no icon-only badges
- `BuyButton` has visible label + `aria-label` for provider context
- Navy on white = WCAG AAA; verdict chips audited to AA at new saturation levels
- Visible focus ring on all clickable elements
- DOM order matches visual order (no CSS `order` that breaks tab sequence)

## Performance

- One added JOIN on the comparison page query (`include: { fdaGenericDrug: true }`) — ~5ms on Neon
- No new client-side JS beyond existing `VoteButtons` + `EvidenceForm`
- `BuyButton` is a pure link; no JS click handler
- Importer: ~40k-row one-shot script, runs monthly — no performance concerns

## Open Questions (for implementation phase)

1. Non-pharma `scientificSignal.kind = "unknown"` — does it render a neutral chip ("Active ingredients not catalogued") or stay hidden entirely? Decide during Phase C based on visual fit.
2. Sticky "↓ Vote" pill in desktop header — ship in Phase C or defer to v2? Likely defer pending engagement data.
3. Homepage "Trending" query — strict pharma-only in Phase D, or weighted toward pharma with occasional non-pharma featured? Keep strict for now; revisit after 2 weeks of data.
4. Affiliate program enrollment — GoodRx affiliate (via Impact?), Amazon Associates, Cost Plus's partnership program. Out of band; not blocking code changes.
