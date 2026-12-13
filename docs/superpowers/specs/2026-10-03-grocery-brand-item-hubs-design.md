# Grocery-first launch: brand item hubs and one-tap voting

**Date:** 2026-10-03
**Status:** Approved in conversation, awaiting written-spec review
**Base branch:** `claude/website-review-roadmap-d90d45` (review fixes, fact-first
equivalence layer, 505 tests green). This work is built on top of it.

## Goal

Launch genericornot.com as a **grocery-first** site: the owner can quickly track
name-brand grocery items, and shoppers can easily mark whether each store-brand
alternative is worth buying. Pharma pages built on the FDA Orange Book stay, as a
secondary section, with their sourced answers unchanged.

## Decisions (made with the owner)

| Question | Decision |
|---|---|
| Site focus | Grocery-first; keep pharma as a secondary section |
| Structure | **Brand item hub**: one page per name-brand item listing every store-brand alternative |
| Voting | **One tap after sign-in**; a signed-out tap is held across sign-in and saved on return; 1-hour account-age block removed |
| "Keep track of" | Build and curate the catalog (admin fast-add + user suggestions to the approval queue). No personal lists, no price history |
| Data model | **Approach A**: new `BrandItem` table; existing `ProductComparison` rows become its alternatives |

## Non-goals (deferred)

Price tracking over time, personal saved lists, grocery subcategories (cereal,
dairy…), anonymous voting, Sentry, CSP.

## 1. Data model

### New model `BrandItem`

```prisma
model BrandItem {
  id         String           @id @default(uuid())
  slug       String           @unique
  name       String           // "Cheerios"
  brand      String           // "General Mills"
  size       String?          // "18 oz"
  categoryId String
  status     ComparisonStatus @default(PENDING)
  submittedById String?
  createdAt  DateTime         @default(now())
  updatedAt  DateTime         @updatedAt

  category     Category            @relation(fields: [categoryId], references: [id])
  submittedBy  User?               @relation("BrandItemSubmittedBy", fields: [submittedById], references: [id])
  alternatives ProductComparison[]

  @@index([categoryId])
  @@index([status])
}
```

### Change to `ProductComparison`

Add `brandItemId String?` + relation + `@@index([brandItemId])`. Grocery and
household rows get one; pharma rows stay `null` and keep their current
`/compare/[slug]` pages with no behaviour change.

A `ProductComparison` with a `brandItemId` is called an **alternative** in the
UI. Its `nameBrand*` columns stay populated (search, pair pages and SEO read
them); they are kept in sync with the parent `BrandItem` when an alternative is
created through the new flow.

### Production migration

Additive only (new table, new nullable column, indexes), so it is safe to apply
while the old code is still deployed. Ship as
`prisma/apply-brand-item-migration.ts`, following the pattern of
`apply-equivalence-migration.ts`: idempotent (`IF NOT EXISTS`), prints the target
host, and asks for confirmation.

### Backfill: `scripts/build-brand-items.ts`

- Pure planner `planBrandItems(rows)` in `src/lib/brand-items.ts`, tested in
  isolation, plus a thin CLI script. Dry run by default; `--apply` writes after
  a confirmation prompt.
- Input: every non-pharma `ProductComparison` (category slug not in
  `PHARMA_CATEGORY_SLUGS`) with `brandItemId = null`.
- Grouping key: `normalize(nameBrand) + "|" + normalize(nameBrandProductName)`,
  where `normalize` lowercases, trims, collapses whitespace, and strips
  punctuation and `®`/`™`. The `BrandItem.name` is `nameBrandProductName` with a
  leading brand prefix removed when present ("Bumble Bee Chunk Light Tuna" with
  brand "Bumble Bee" becomes "Chunk Light Tuna").
- `BrandItem.status` = `APPROVED` if any row in the group is `APPROVED`, else
  `PENDING`. `categoryId` = the group's most common category.
- Slug from `generateSlug(brand + " " + name)` with the existing collision
  handling.
- **Ambiguity report:** the dry run lists groups that span more than one
  category, and pairs of keys within edit distance 2 (likely typos), so the owner
  can fix the source rows before applying. The planner never merges fuzzy
  matches on its own.
- Idempotent: rows that already have a `brandItemId` are skipped.

### Integrity fix change

`planIntegrityFix` **no longer unpublishes non-pharma comparisons.** It still:
- resets `verdict`/`confidenceScore`/`totalVotes` to the truth from `Vote` rows
  (removes the seed's fabricated counts), and
- downgrades uncited `CONFIRMED` evidence.

`unpublishIds` and its handling in `scripts/fix-integrity.ts` are removed, and the
tests are updated to assert grocery rows stay `APPROVED`.

## 2. Pages

### Hub page `/item/[slug]` (new, server component, ISR 60s)

Must not read cookies or headers (same rule as the comparison page). Raises
`notFound()` from `generateMetadata` for unknown or non-`APPROVED` slugs.

Content, top to bottom:
1. **Header**: logo/emoji (`ProductIcon`), name, brand, size, category link.
2. **Alternatives list**: approved alternatives only. One row per alternative:
   - store brand + product name, store, price, savings % (`computeSavings`)
   - sourced fact when `resolveEquivalence` returns a non-`UNVERIFIED` basis
     (e.g. `SAME_MANUFACTURER`), with its citation link
   - community read (see §3) and the three one-tap buttons
   - link "Details & evidence →" to `/compare/[slug]`
   - sort order: verdict strength (SAME_QUALITY > CLOSE_ENOUGH > MIXED >
     NOT_WORTH_IT > PENDING), then vote count desc, then savings desc. Computed
     from live tallies, never stored counters.
3. **"Know another store version? Add it"**: links to
   `/submit?brandItem=<slug>`.
4. Empty state (approved hub, no approved alternatives): `EmptyState` with the
   same add link.

### Pair page `/compare/[slug]` (existing)

Unchanged for pharma. For an alternative (has `brandItemId`): breadcrumb and a
"← All {brand item} alternatives" link to the hub; vote buttons use grocery
wording (§3).

### SEO

- Hub metadata: title `Is store-brand {name} worth it? {up to 3 store brands} & more`,
  description built from alternative count and best savings. JSON-LD:
  `ItemList` of alternatives. **No `aggregateRating`, ever.**
- Hubs are **indexed** when they have at least one approved alternative. They
  carry real content (stores, prices, savings) from day one.
- Grocery pair pages keep the existing rule (noindex when no sourced basis),
  extended so a pair with ≥5 real votes is also indexed.
- Sitemap: add approved hubs with ≥1 approved alternative.

### Homepage

- Hero: "Is the store brand worth it?" with the search bar. Popular searches
  become grocery terms that resolve to published hubs (cereal, coffee, ketchup,
  paper towels, peanut butter, tuna). A test asserts each suggestion maps to a
  seeded hub, as the current pharma suggestions do.
- "Recently added" grid of hub cards (newest approved hubs).
- Category grid (existing, live counts) now counts hubs plus standalone
  comparisons.
- Smaller "Pharmacy" section linking to `/categories/health-otc`, worded around
  FDA-sourced answers.
- The "trending" query no longer filters to `equivalenceBasis != UNVERIFIED`.
  It shows hubs ordered by live vote count, then newest.

### Hub card (`BrandItemCard`, new)

Brand item name, brand, logo, alternative count, best savings %, and the
top-rated alternative's community read. Used on the homepage, category pages,
and search results.

### Category and search listings

- Category pages list hubs (as `BrandItemCard`) plus standalone comparisons
  without a hub (pharma), sorted as today.
- Search keeps querying `ProductComparison`. Results with a `brandItemId` are
  collapsed into one hub card per brand item (first-ranked position wins).
  `BrandItem` gets no tsvector of its own: the alternatives' `nameBrand*` text
  already covers its name.

### Navigation

Navbar: Categories · Top rated · New · **Add an item** (was "Submit") ·
Pharmacy. "Top rated" ranks alternatives by live votes for grocery.

## 3. Voting

### Wording

Grocery alternatives: **Worth it** (SAME_QUALITY) · **Close enough**
(CLOSE_ENOUGH) · **Stick with brand** (NOT_WORTH_IT). Pharma keeps
"Worked the same / Close enough / Noticed a difference". `VoteButtons` takes a
`variant: "grocery" | "pharma"` prop. Stored `VoteValue`s are unchanged.

### Display rules (pure helper `describeCommunityRead(tally)` in `verdict.ts`)

| Real votes | Shown |
|---|---|
| 0 | "No ratings yet — be the first" |
| 1–4 | "Early read: {n} of {total} say {top label}" with no verdict badge (ties: "Early read: split") |
| ≥5 | Verdict badge from `computeVerdict` (existing >40% plurality rule) + "{total} ratings" |

Every count comes from `tallyVotes()` over real `Vote` rows.

### One-tap flow

- **Signed in:** tap → optimistic select → `POST /api/votes`. On failure, revert
  and show the error inline. Tapping the current choice again does nothing.
- **Signed out:** tap → write `{comparisonId, value, at}` to `sessionStorage` key
  `gon:pendingVote` → navigate to `/auth/signin?callbackUrl=<current path + #alt-<id>>`.
  After sign-in, the `VoteButtons` instance whose `comparisonId` matches posts
  the pending vote once, clears the key, and shows "Saved your vote". Pending
  votes older than 30 minutes are discarded.
- **Sign-in form:** honour `callbackUrl` from the query string. Accept only
  same-origin relative paths starting with `/` and not `//`, else fall back to
  `/`. Covered by tests (open-redirect guard).
- **Reader's own votes on an ISR page:** `GET /api/votes?comparisonIds=a,b,c`
  (max 50 ids) returns `{ votes: { [comparisonId]: value } }` for the session
  user in one query. The existing single `comparisonId` form stays for the pair
  page. The hub fetches once and passes each row its value.
- **API changes (`POST /api/votes`):** remove the 1-hour account-age check. Keep
  the rate limiter and auth requirement. After writing, `revalidatePath` both
  `/compare/[slug]` and, when present, `/item/[brandItemSlug]`.

## 4. Adding items

### Submit page (`/submit`), two steps, auth-gated

1. **Brand item:** type-ahead over approved and the user's own pending
   `BrandItem`s (`GET /api/brand-items?q=`). Pick one, or "Create new"
   (name, brand, size, category). Prefilled when opened with `?brandItem=<slug>`.
2. **Store version:** store brand, product name, store, price (optional), and
   the name-brand price (optional, prefilled from the hub's most recent
   alternative). Optional note becomes `COMMUNITY` evidence, as today.

Signed-out view offers every configured provider via a link to `/auth/signin`,
not just Google.

### API

- `GET /api/brand-items?q=` (search) and `POST /api/brand-items` (create).
  Rate-limited; slug collision handling; duplicate check on the normalized key
  from §1 returns the existing item.
- `POST /api/comparisons` accepts an optional `brandItemId`. When present, it
  copies `nameBrand`/`nameBrandProductName`/`categoryId` from the brand item and
  ignores client values for those fields.
- **Admin fast path:** when the session user is `ADMIN`, new brand items and
  alternatives are created `APPROVED`, and a pending parent brand item is
  approved along with its first approved alternative.

### Admin queue

`SubmissionQueue` shows pending brand items and pending alternatives, with the
parent brand item named on each alternative. Approving an alternative whose
brand item is pending approves both. Rejecting a brand item rejects its pending
alternatives.

## 5. Seed

`prisma/seed.ts` creates `BrandItem`s for its grocery/household pairs through the
same `planBrandItems` planner, so local data matches the production backfill. It
creates **no** votes and no counter values (the existing integrity rule). The
seed is for local and dev databases only and is never run against production.

## 6. Error handling

- Hub and pair pages: DB failure → existing `error.tsx` boundary; unknown slug →
  real 404 from `generateMetadata`.
- `VoteButtons`: network or 4xx/5xx → revert the optimistic state and show the
  API's error message; 401 → treat as signed out (start the pending-vote flow);
  429 → "Slow down a moment".
- `sessionStorage` unavailable (private mode) → fall back to plain redirect
  to sign-in without a held vote.
- Backfill and migration scripts: dry-run default, print the target host, require
  typed confirmation, and run in a transaction per brand item.

## 7. Testing

Vitest, colocated `__tests__/`, fixtures from `src/test/fixtures.ts` (add
`makeBrandItem`). New or changed coverage:

- `planBrandItems`: grouping, normalization, name prefix stripping, status and
  category selection, ambiguity report, idempotency, pharma exclusion.
- `planIntegrityFix`: no unpublishing; counters and evidence still corrected.
- `describeCommunityRead`: 0 / 1–4 / tie / ≥5 boundaries.
- Hub sort order from live tallies.
- `POST /api/votes`: new accounts can vote; revalidates hub path;
  `GET` with `comparisonIds` (limit, auth, shape).
- `VoteButtons`: grocery wording, optimistic revert, pending-vote store and
  resume, expiry, 401 handling.
- Sign-in `callbackUrl` sanitizer: relative OK; absolute, `//evil`,
  `javascript:` rejected.
- `/api/brand-items` GET/POST, `/api/comparisons` with `brandItemId`, admin
  auto-approve.
- Hub page: renders alternatives, 404 for unknown/pending, never calls
  `getServerSession`, metadata + `ItemList` JSON-LD without `aggregateRating`.
- Sitemap includes hubs; homepage suggestions resolve to hubs.

Gate before pushing: all tests pass, `npx tsc --noEmit` clean,
`npx eslint src --max-warnings=0` clean, `npm run build` succeeds.

## 8. Launch sequence

Code ships as one PR (`review-roadmap` branch + this work) into `master`. Each
production step below is confirmed with the owner before it runs:

1. `npx tsx prisma/apply-equivalence-migration.ts` (existing, additive)
2. `npx tsx prisma/apply-brand-item-migration.ts` (new, additive)
3. Merge the PR → Vercel auto-deploys
4. `npx prisma db push` (drops unused `fdaGenericDrugId`; only after deploy)
5. `npx tsx scripts/fix-integrity.ts` dry run → owner review → `--apply`
6. `npx tsx scripts/build-brand-items.ts` dry run → owner reviews groupings → `--apply`
7. Optional: `npx tsx scripts/generate-drug-pages.ts --apply` for pharma pages
8. Smoke test production: homepage, a hub, one vote end-to-end, sign-in round trip
9. **Owner:** submit `/sitemap.xml` to Google Search Console and Bing Webmaster Tools

`CLAUDE.md` is updated to describe the grocery-first architecture, the hub model,
the revised integrity rule, and this launch sequence.

## Refinements made during planning

- The brand item key strips a leading brand from the product name, so "Bumble Bee Chunk Light Tuna" and "Chunk Light Tuna" (brand Bumble Bee) are one item.
- Homepage suggestions are coffee, ketchup, tuna, yogurt, flour, spaghetti — the seed has no cereal, peanut butter or paper towel items.
- Category counts keep counting approved comparisons (each store version is one).
- Grocery pair pages hide the "We haven't verified this one yet" banner; pharma pages keep it.
- Top Rated shows most-rated store brands (live votes) above verified generics.
- The submit form does not prefill the name-brand price from earlier alternatives (deferred; prices vary by store).
