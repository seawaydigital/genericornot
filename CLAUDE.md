# GenericOrNot

## Project Overview

Community-driven website where shoppers look up a name-brand grocery item and see which store-brand alternatives other shoppers say are worth buying. **Grocery-first:** each name-brand item has a hub page (`/item/[slug]`) listing every store brand with one-tap "Worth it / Close enough / Stick with brand" ratings. Pharma pages (FDA Orange Book) remain as a secondary section with sourced equivalence answers.

**Live site:** https://genericornot.com
**GitHub repo:** https://github.com/seawaydigital/genericornot
**Domain registrar:** Porkbun (genericornot.com)

## Tech Stack

- **Framework:** Next.js 16.4.3 (App Router) with TypeScript
- **Database:** Neon PostgreSQL (serverless, free tier, project "GenericOrNot", US East 2 Ohio)
- **ORM:** Prisma v7 (uses `@prisma/adapter-neon` driver adapter, config in `prisma.config.ts`)
- **Auth:** NextAuth.js v4 with Google OAuth + Facebook OAuth + @auth/prisma-adapter v2
- **Styling:** Tailwind CSS v4
- **Brand Logos:** logo.dev API (free tier 500K req/month, token in `NEXT_PUBLIC_LOGO_DEV_TOKEN`)
- **Hosting:** Vercel (auto-deploys from GitHub master branch)
- **Testing:** Vitest 4.1.2 + React Testing Library + happy-dom (617 tests passing)
- **Search:** PostgreSQL full-text search (tsvector + trigram) — migration applied, 100 rows indexed. Falls back to Prisma `contains` if tsvector unavailable.

## Visual Design

**Light editorial theme** inspired by Stripe/Apple aesthetics:
- **Background:** Warm off-white (`#fafaf8`)
- **Primary accent:** Navy blue (`#0d1b4a`) for links, buttons, branding
- **Typography:** DM Sans (body) + Instrument Serif (headlines/logo italic accent)
- **Cards:** White background with subtle gray border + shadow (defined as `glass` CSS utility)
- **Verdict colors:** Emerald (worth it), Amber (close enough), Red (stick with brand)
- **Footer tone:** Editorial — uppercase tracking, "Transparency is our only product"
- **Comparison page:** 2-column layout on desktop (main content + sticky sidebar)

## Project Structure

```
src/
  app/                    # Next.js App Router pages and API routes
    api/
      auth/[...nextauth]/ # Auth endpoints (Google + Facebook OAuth)
      votes/              # Vote API (cast/change vote, recompute verdict)
      comparisons/        # Comparison CRUD (GET list/single, POST create)
      comparisons/[slug]/flag/ # Flag comparison as outdated (one OutdatedFlag row per person)
      evidence/           # Evidence submission (GET/POST)
      search/             # Search API
      admin/              # Admin actions (approve/reject pending submissions)
      admin/evidence/[id]/ # DELETE a piece of evidence (moderation)
      admin/users/[id]/   # PATCH { banned, removeEvidence? } — suspend / reinstate an account
      categories/         # GET categories list
      brand-items/        # Search/fetch/create brand items
    auth/
      signin/             # Custom sign-in page (Google + Facebook)
    item/[slug]/          # Brand item hub (ISR 60s, never reads the session)
    compare/[slug]/       # Comparison detail page (2-column: BrandHero + sidebar)
    categories/           # Category index page
    categories/[slug]/    # Category browsing with filters
    top-rated/            # Top rated comparisons by confidence score
    new/                  # Recently added comparisons
    search/               # Search results page
    submit/               # Submit new comparison (auth-gated)
    user/[username]/      # User profile
    admin/                # Admin dashboard (admin-only)
    about/                # Editorial independence policy
    privacy/              # Privacy policy
    terms/                # Terms of service
    contact/              # Contact page with FAQ
    not-found.tsx         # Custom 404 page with search
    loading.tsx           # Homepage loading skeleton
    icon.svg              # Favicon (G? in emerald/dark)
    apple-icon.svg        # Apple touch icon
    sitemap.ts            # Dynamic sitemap generation
    robots.ts             # Robots.txt
  components/
    layout/               # Navbar, Footer, SearchBar, Providers (SessionProvider)
    comparison/           # ProductCard, VerdictBadge, GenericStatusBadge, BrandHero,
                          # GenericAlternative, QuickFacts, VoteButtons, VoteBreakdown,
                          # EvidenceList, EvidenceForm, FreshnessIndicator, FlagOutdatedButton
    category/             # CategoryGrid, CategoryFilter
    home/                 # TrendingSection, RecentActivity
    hub/                  # BrandItemCard, AlternativeRow, HubAlternatives
    admin/                # SubmissionQueue, ModerationPanel (recent evidence, suspensions)
    ui/                   # Badge, Button, Card, EmptyState, ProductIcon, Skeleton
  lib/
    db.ts                 # Prisma client singleton (PrismaNeon adapter)
    auth.ts               # NextAuth config (Google + Facebook providers, conditional on env vars, JWT, Prisma adapter)
    equivalence.ts        # resolveEquivalence() — the page's primary answer + NTI cautions
    evidence.ts           # resolveEvidenceConfidence() — CONFIRMED requires a citation
    drug-page.ts          # planDrugPage() — brand<->molecule page generation from FDA rows
    integrity.ts          # planIntegrityFix() — reconcile stored counters against Vote rows
    verdict.ts            # tallyVotes() + verdict computation (pure) + savings calculation
    search.ts             # Search: tsvector full-text with trigram fallback → Prisma contains fallback
    slug.ts               # Slug generation with collision handling
    rate-limit.ts         # Rate limiting (in-memory sliding window, per API route)
    active-user.ts        # requireActiveUser() — DB-backed auth for every write route
    admin.ts              # requireAdmin() — DB role check (built on requireActiveUser)
    limits.ts             # LIMITS + isSafeHttpUrl/parseOptionalLink for user input
    seo.ts                # SEO metadata helpers (brand-first titles, JSON-LD, serializeJsonLd)
    brand-logos.ts        # Brand-to-domain mapping for logo.dev API (75+ brands)
    brand-items.ts        # planBrandItems() — pure grouping of pairs into hubs; brandItemKey()
    hub.ts                # Pure hub shaping: toAlternativeView, rankAlternatives, summarizeHub, collapseToHubs
    hub-queries.ts        # getHub(), getHubCards() — DB loaders
    vote-labels.ts        # Vote wording per variant (grocery/pharma); formatCommunityRead()
    pending-vote.ts       # Holds a signed-out vote in sessionStorage across sign-in
    safe-callback.ts      # Same-site-only callbackUrl for the sign-in page
    slugify.ts            # Pure slugify (scripts and seed import it)
  prisma/
    schema.prisma         # Database schema (all models + enums + searchVector tsvector field)
    seed.ts               # Seed data (120 comparisons: 100 US + 20 Canadian, uses PrismaNeon adapter)
    seed-guard.ts         # checkSeedTarget() — the seed refuses non-local hosts unless confirmed
    apply-moderation-migration.ts # Additive prod migration: User.bannedAt + OutdatedFlag
    apply-brand-item-migration.ts # Additive prod migration: BrandItem table + ProductComparison.brandItemId
    apply-search-migration.ts  # Script to apply full-text search indexes (run with npx tsx)
    search_vector_migration_backup/ # Raw SQL for tsvector migration
  test/
    setup.ts              # Vitest setup (jest-dom matchers, cleanup)
    mock-prisma.ts        # Reusable Prisma mock for tests
  types/
    next-auth.d.ts        # Session type augmentation (id, role, username)
```

## Data Model

- **BrandItem** — a name-brand product a shopper recognises (`name`, `brand`, `size?`, `categoryId`, `status`). Its store-brand alternatives are `ProductComparison` rows with `brandItemId` set. Pharma comparisons never have a `brandItemId`.
- **ProductComparison** — central entity with generic + name brand details, equivalence basis + citation, pharma identity (activeIngredient/strength/dosageForm/route/isPrescription), clinicalCaution, verdict, confidence, status, lastVerifiedAt, flaggedOutdated, flagCount, searchVector (tsvector)
- **FdaDrug** — FDA Orange Book reference table, one row per approved product. **No relation to ProductComparison**: a comparison is a brand↔molecule pair and resolves *many* FdaDrug rows by normalised `activeIngredient` (every strength, form, and applicant)
- **Vote** — one per user per comparison (upsert), triggers verdict recomputation
- **Evidence** — user-submitted proof with confidence tier (CONFIRMED/COMMUNITY/UNVERIFIED)
- **OutdatedFlag** — one row per user per comparison flagged as outdated (unique on `userId + comparisonId`); `ProductComparison.flagCount` is rewritten from its count
- **User** — Google or Facebook OAuth, auto-generated username, USER or ADMIN role, `bannedAt` (set when an admin suspends the account). Same email across providers = same account (allowDangerousEmailAccountLinking: true on all providers)
- **Category** — flat list with emoji icons and comparison counts (8 categories)
- **Account/Session/VerificationToken** — NextAuth adapter tables

## Core Business Logic

### Grocery hubs and voting — the primary experience

- A hub lists approved alternatives ranked by live votes (`rankAlternatives`): verdict strength, then vote count, then savings.
- Community read (`describeCommunityRead`): 0 votes → "No ratings yet"; 1–4 → "Early read: 2 of 3 say worth it" (no badge); ≥5 → verdict.
- One-tap voting: signed-out taps are stored under `sessionStorage["gon:pendingVote"]` (30-minute TTL), the reader signs in via `/auth/signin?callbackUrl=…#vote-<id>`, and `VoteButtons` casts the held vote on return. There is no account-age block; rate limiting still applies.
- Hub pages are ISR-cached. The reader's votes for every row load in one call: `GET /api/votes?comparisonIds=a,b,c` (max 50).
- Admins' own brand items and store brands are created APPROVED; everyone else's go to the admin queue. Approving a store brand approves its pending hub; rejecting a hub rejects its pending store brands.
- Indexing: hubs with ≥1 approved alternative are indexed and in the sitemap; pair pages are indexed when they have a sourced basis or ≥5 real votes.

### Equivalence — the pharma answer (`src/lib/equivalence.ts`)

**Pharma pages are fact-first.** A page's headline answer comes from sourced
evidence, not from votes. This is what lets a page carry value on day one with
zero users; the vote-only model could not, because a verdict needed 5 votes so
every new page said "we don't know".

`resolveEquivalence(comparison, fdaDrugs)` is pure over already-fetched rows.
Tiers, strongest first:

| Basis | Meaning |
|---|---|
| `REGULATORY_BIOEQUIVALENT` | FDA AB-rated (Orange Book) |
| `IDENTICAL_FORMULATION` | Same active ingredient + strength |
| `SPEC_MATCH` | Same measurable spec (e.g. both MERV 8) |
| `SAME_MANUFACTURER` | Documented shared production |
| `DIFFERS` | Sourced evidence they are NOT equivalent |
| `UNVERIFIED` | Nothing sourced — no claim displayed |

Precedence: FDA data > hand-written assertion > inferred formulation match.
Pharma answers shown to a reader are **always derived live from `FdaDrug`
rows** — the monthly Orange Book refresh needs no invalidation pass.

The stored `equivalenceBasis` column is a **sort key only**, written by the page
generator so list queries have something to order by. Never trust it for
display. `EquivalenceBasis` is declared strongest-first and Postgres compares
enums by declaration order, so `orderBy: { equivalenceBasis: "asc" }` is
strongest-evidence-first — **that declaration order is load-bearing.**

### Displayed numbers must come from rows, not counters

A recurring bug class in this codebase: a denormalised counter is written once,
never corrected, and then displayed as fact. It has bitten three times —
`totalVotes` (fabricated by the seed), `confidenceScore`, and
`comparisonCount` (incremented on approval, never decremented, so it survives
unpublishing).

Rule: **counters may be stored for sorting and filtering; anything shown to a
reader is counted live.** Categories use `_count` with a `status: APPROVED`
filter; the comparison page recomputes votes via `tallyVotes()`.

### Clinical safety — non-negotiable

- Narrow-therapeutic-index drugs (levothyroxine, warfarin, digoxin, lithium,
  phenytoin, tacrolimus and others) carry a caution **even when AB-rated**,
  because substitution is clinically contested for them. Levothyroxine is among
  the most-prescribed drugs in the US, so this is routine, not an edge case.
- Headlines **attribute** claims: "The FDA rates these as bioequivalent".
  Never "safe to switch" — that is a clinician's call. Tests assert this.

### Vote integrity — read before touching votes

For pharma, votes are the *secondary* signal; for grocery they are the answer, which makes the integrity rule below even more important: they answer "did it work for you", not "is it
the same". Hard rule:

> If a number is displayed as a vote count, a `Vote` row must exist behind it.

The seed previously synthesised vote distributions from a desired verdict,
publishing fabricated consensus to readers and to Google. That is removed. The
denormalised `verdict`/`confidenceScore`/`totalVotes` columns exist **only** to
make list queries sortable and are never trusted for display — the comparison
page recomputes from real `Vote` rows via `tallyVotes()`. No `aggregateRating`
is ever emitted in JSON-LD.

### Write paths and moderation — read before adding a route

- **Authenticate writes with `requireActiveUser()`** (`src/lib/active-user.ts`), never
  `getServerSession()` alone. Sessions are 30-day JWTs, so the token cannot reflect a
  suspension (`User.bannedAt`), a role change, or a deleted account; this helper reads
  the account from the database on every write. `requireAdmin()` is built on it and
  checks the database role, not the token's.
- **Bound every user-supplied field** with `LIMITS` from `src/lib/limits.ts`, and accept
  links only through `parseOptionalLink()` (absolute http(s), ≤ 2,048 chars; blank = none).
  Forms mirror the limits with `maxLength`. Evidence publishes immediately, so these are
  the only gate before content goes live.
- **Never `JSON.stringify` into a `<script>`.** Use `serializeJsonLd()` (`src/lib/seo.ts`):
  submitted names reach JSON-LD verbatim, and a raw `</script>` ends the element.
- **Outdated flags are one row per person** (`OutdatedFlag`); `flagCount` is rewritten
  from that count, so the three-flag threshold counts people, not clicks.
- **Moderation lives on `/admin`**: recent evidence (delete, or suspend the author with
  an option to remove everything they posted) and suspended accounts (reinstate).
  Admins cannot be suspended — demote first.
- Contributor links render with `rel="nofollow ugc"`.

### Verdict Computation (`src/lib/verdict.ts`)
- `tallyVotes(votes)` — the only supported way to derive counts from Vote rows
- PENDING: < 5 votes
- SAME_QUALITY / CLOSE_ENOUGH / NOT_WORTH_IT: plurality > 40%
- MIXED: no category > 40%
- Confidence: `min(100, totalVotes * 2) * (topVotePercent / 100)` — computed but
  no longer surfaced in the UI

### Drug page generation (`src/lib/drug-page.ts`)

`planDrugPage(fdaRows)` builds one page per **brand↔molecule** pair ("is
atorvastatin the same as Lipitor"), not per strength or applicant. Returns
`null` — no page — when there is no branded RLD or no marketed AB-rated
generic, which is what keeps the generated set from becoming thin content.

### Savings: `((nameBrandPrice - genericPrice) / nameBrandPrice * 100)` — null if either price missing

### Brand Logo Resolution (`src/lib/brand-logos.ts`)
- Maps 75+ brand names to website domains
- `getBrandLogoUrl(brandName)` returns logo.dev URL or null if no token/no mapping
- Used by ProductIcon component with emoji fallback

### Search (`src/lib/search.ts`)
- Parses "X vs Y" queries
- Tries tsvector full-text search with `ts_rank()` + `similarity()` (trigram fuzzy matching)
- Falls back to Prisma `contains` if tsvector unavailable
- Migration already applied to production (100 rows indexed, trigger auto-updates new rows)
- Re-run if needed: `npx tsx prisma/apply-search-migration.ts` (idempotent)

## Authentication

All providers registered conditionally on env vars — app boots cleanly with any subset configured.
Sign-in buttons appear/hide automatically based on which providers are active.

Configured providers in `src/lib/auth.ts`:
1. **Google OAuth** — `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` — ✅ LIVE
2. **Facebook OAuth** — `FACEBOOK_CLIENT_ID` + `FACEBOOK_CLIENT_SECRET` — ✅ LIVE (app published in Meta developer portal)

Both providers use `allowDangerousEmailAccountLinking: true` — same email across providers = same account, no duplicates.

Custom sign-in page at `/auth/signin` (server component passes available provider IDs to `SignInForm` client component).
Sign-in links throughout the app point to `/auth/signin` (not `/api/auth/signin`).

## CSS Design System (`src/app/globals.css`)

Custom Tailwind v4 utilities defined via `@utility`:
- `glass` — white card: `bg-white`, `border-gray-200`, `shadow-sm`
- `glass-hover` — hover state: lighter bg, darker border, larger shadow
- `gradient-mesh` — subtle navy radial gradients for hero background
- `accent-line` — 40px navy line before section headers
- `gradient-divider` — full-width gray gradient horizontal rule
- `animate-fade-up` / `animate-fade-in` — entrance animations with `delay-*` variants
- `card-lift` — hover lift + shadow for interactive cards
- `skip-link` — visually hidden until focused; the layout renders one before the navbar

Global rules in `globals.css` (not utilities):
- `:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible` — one navy
  focus ring for the whole app, at zero specificity so components can override it
- `@media (prefers-reduced-motion: reduce)` — neutralises animation, transition, smooth scroll
- `@theme inline` maps `--font-sans` / `--font-serif` so `font-sans` / `font-serif` resolve to
  the Next.js font variables

Color tokens: `--background: #fafaf8`, `--navy: #0d1b4a`, `--navy-light: #1e3a7a`

## Development Commands

```bash
npm run dev          # Start dev server (port 3000)
npm test             # Run Vitest tests (617 tests)
npm run test:watch   # Watch mode
npm run build        # Build (includes prisma generate)
npx prisma db push   # Push schema to database
npx prisma db seed   # Seed database — DELETES EVERY ROW FIRST (users, votes, evidence).
                     # Refuses any non-local host unless SEED_CONFIRM_HOST=<that host> is set.
npx prisma studio    # Visual DB browser
npx prisma generate  # Regenerate Prisma client
npx tsx prisma/apply-search-migration.ts  # Apply full-text search indexes
```

## Admin Operations

```bash
# Promote a user to ADMIN role (must sign in at least once first)
npx tsx scripts/promote-admin.ts you@example.com
```

```bash
# Reconcile stored vote counters against real Vote rows and downgrade uncited CONFIRMED evidence. Dry-run. (It no longer unpublishes anything.)
npx tsx scripts/fix-integrity.ts
```

```bash
# Additive BrandItem migration (table, column, FKs). Safe before deploy.
npx tsx prisma/apply-brand-item-migration.ts

# Group existing grocery/household pairs into hubs. Dry-run by default.
npx tsx scripts/build-brand-items.ts
```

```bash
# Generate brand<->molecule pages from imported Orange Book data. Dry-run by
# default; --molecules takes a newline-delimited ranked ingredient list.
npx tsx scripts/generate-drug-pages.ts --limit 300
```

```bash
# Additive half of the equivalence schema change (enum + 5 columns + index).
# Safe while the old code is still deployed; `prisma db push` afterwards
# drops the unused fdaGenericDrugId column once the new code is live.
npx tsx prisma/apply-equivalence-migration.ts
```

```bash
# Additive moderation schema (User.bannedAt + OutdatedFlag table). Safe while the
# old code is still deployed; run it before deploying code that reads either.
npx tsx prisma/apply-moderation-migration.ts
```

**Launch order** (each step touches production; run it only after the owner says yes to that step):
1. L1 `npx tsx prisma/apply-equivalence-migration.ts` (additive)
2. L2 `npx tsx prisma/apply-brand-item-migration.ts` (additive)
3. L2b `npx tsx prisma/apply-moderation-migration.ts` (additive)
4. L3 merge the PR into `master`; wait for the Vercel deploy to show Ready
5. L4 `npx prisma db push` — should only drop `fdaGenericDrugId`
6. L5 `npx tsx scripts/fix-integrity.ts` dry run → owner review → `--apply` (nothing is unpublished)
7. L6 `npx tsx scripts/build-brand-items.ts` dry run → owner reviews groupings → `--apply`
8. L7 optional: `npx tsx scripts/generate-drug-pages.ts --limit 300` → `--apply`
9. L8 smoke test: homepage hub cards, a hub page, a vote that sticks, the signed-out vote round trip, `/item/` URLs in the sitemap
10. L9 owner: submit `/sitemap.xml` to Google Search Console and Bing Webmaster Tools

The Orange Book import has already been run on production (48,083 `FdaDrug` rows as of 2026-09-12).

⚠️ **Never run a bare `prisma db push` for this schema against production
before the new code is deployed.** It drops `fdaGenericDrugId`, which the
previously deployed code still selects, so every comparison query would fail
until the deploy finishes.

⚠️ **The production database still holds the fabricated vote counters.** The
code no longer produces or displays them, but the stored values remain until
`fix-integrity.ts --apply` is run against production. It rewrites counters only;
nothing is unpublished. As of 2026-09-12 production has exactly one
real `Vote` row.

Point your local `.env` `DATABASE_URL` at the target database (prod or dev) before running. The user must have signed in at least once so their `User` row exists. Script is idempotent.

## Architecture Decisions

- **NextAuth v4** (not v5 beta) — stable API, all code uses `NextAuthOptions`, `getServerSession`
- **Prisma v7** with `@prisma/adapter-neon` — requires driver adapter for serverless Postgres
- **Prisma db push** (not migrate dev) — used for initial setup; search vector migration stored separately
- **prisma generate in build** — `package.json` build script runs `prisma generate && next build`; `postinstall` also runs `prisma generate` for Vercel deployments
- **Rate limiting in API route handlers** (not edge middleware) — edge middleware is stateless on Vercel
- **ISR caching** — comparison pages (60s), category pages (5min), homepage (2min), search (always dynamic). **The comparison page must never read cookies or headers** (`getServerSession`, `headers()`, `cookies()`): doing so silently opts the route out of ISR. The reader's own vote is fetched client-side by `VoteButtons` from `GET /api/votes`; vote and evidence POSTs call `revalidatePath` so the cache stays current.
- **`notFound()` is raised from `generateMetadata`** on the comparison page, not only the page body. Thrown after the loading shell has streamed it can only yield a 200 (a soft 404); metadata resolves before the response starts.
- **Security headers in `next.config.ts`** — X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy. No CSP yet: Next's inline scripts and Vercel Analytics need a nonce-based policy from middleware.
- **Test fixtures come from `src/test/fixtures.ts`** (`makeComparison`, `makeCategory`, `makeUser`, `makeSession`) so a schema addition does not break every hand-written row literal. `asMock()` in `mock-prisma.ts` types Prisma's overloaded `groupBy`.
- **Server components by default** — client components only for interactive parts (voting, forms, sign-in)
- **Flat categories** for v1 — hierarchical deferred to v2
- **Brand-first UX** — cards lead with name brand product, show generic status as verdict indicator
- **logo.dev for brand images** — free tier (500K/month), publishable token in NEXT_PUBLIC env var, emoji fallback when no token
- **Light editorial theme** — navy (#0d1b4a) primary accent, warm off-white background, DM Sans + Instrument Serif
- **2-column comparison page** — main content (2/3) + sticky sidebar (1/3) on desktop, stacks on mobile
- **Custom sign-in page** — `/auth/signin` split into server page + `SignInForm` client component; buttons auto-show based on registered providers
- **Auth providers** — Google + Facebook only (Microsoft and email magic link were considered and dropped 2026-04-16)
- **Account linking** — `allowDangerousEmailAccountLinking: true` on all providers; same email = one account regardless of sign-in method

## Implementation Status

All phases COMPLETE. Site is live at genericornot.com.

### Completed Features
- Full CRUD: comparisons, votes, evidence, categories
- Google OAuth + Facebook OAuth authentication
- Brand-first UI with logo.dev integration
- SEO (sitemap, robots.txt, JSON-LD, OpenGraph)
- Rate limiting on all mutation endpoints
- Vote integrity (1-hour account age minimum)
- Evidence confidence tiers (CONFIRMED/COMMUNITY/UNVERIFIED)
- Data freshness tracking + outdated flagging
- Admin dashboard for submission review
- Custom 404 page with search
- Loading skeletons for all data pages
- 120 seed comparisons (100 US + 20 Canadian)
- Full-text search upgrade (tsvector + trigram, with migration script)
- All 14 pages: home, categories, categories/[slug], top-rated, new, compare/[slug], search, submit, about, privacy, terms, contact, user/[username], admin

## Environment Variables

See `.env.example` for required variables:
- `DATABASE_URL` — Neon PostgreSQL connection string (set in .env and Vercel) ✅
- `NEXTAUTH_SECRET` — Random secret for JWT signing (set in Vercel) ✅
- `NEXTAUTH_URL` — `https://genericornot.com` (no trailing slash, no www) ✅
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Google OAuth (set in Vercel, Google Cloud project "Generic Or Not") ✅
- `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` — Facebook OAuth (Meta app "Generic or Not", App ID 1875911233106909) ✅
- `NEXT_PUBLIC_LOGO_DEV_TOKEN` — logo.dev publishable API key (set in .env and Vercel) ✅

## Deployment

- **Vercel project:** genericornot (seawaydigital org)
- **Auto-deploy:** pushes to `master` branch auto-deploy to production
- **Domain:** genericornot.com (DNS via Porkbun → Vercel)
- **Database:** Neon project "GenericOrNot", US East 2 (Ohio), seeded with 120 comparisons
- **Google OAuth:** Google Cloud project "Generic Or Not", consent screen published (External), credentials in Vercel ✅
- **Facebook OAuth:** Meta app "Generic or Not" (App ID 1875911233106909), published, credentials in Vercel ✅
- **Domain config:** genericornot.com → Production; www.genericornot.com → 308 redirect to genericornot.com (non-www is canonical)
- **FlexOffers:** Domain verification meta tag added to site header
- **Admin:** andrew@seawaydigital.ca promoted to ADMIN role (username: andrew-austin-468)

## What's NOT Yet Set Up

- [ ] **Error tracking** — No Sentry. Route-level (`src/app/error.tsx`) and root (`src/app/global-error.tsx`) error boundaries exist as safety nets.
- [ ] **Search Console / Bing Webmaster Tools** — Sitemap exists at `/sitemap.xml` but not yet submitted to Google Search Console or Bing Webmaster Tools.
- [ ] **CSP** — needs nonce-based middleware; the other security headers are set.
- [ ] **Facebook app icon** — Meta developer portal requires 1024×1024 icon for app store listing (not blocking functionality).

## What's DONE (recently completed)

- [x] **Site review fixes (2026-09-12)** — Merged `site-architecture` (fact-first equivalence layer) and `ui-polish` (WCAG AA contrast, keyboard nav, EmptyState) branches. Fixed: ISR silently defeated on comparison pages (session read → dynamic); comparison row fetched twice per request; soft 404 for unknown slugs; "Prilosec Prilosec OTC" brand duplication in titles/descriptions/JSON-LD; blank box when logo.dev 404s; missing security headers; 35 tsc errors and 11 eslint errors in tests; `tsconfig.tsbuildinfo` tracked in git.
- [x] **Pre-launch cleanup (2026-04-16)** — Dropped Microsoft (AzureAD) provider, Resend email magic link, and Cloudflare R2 image upload (all dead code). Removed `@aws-sdk/client-s3`, `resend`, `nodemailer`, `@types/nodemailer` deps. Added "Report a problem" mailto link in footer pointing to andrew@genericornot.com.
- [x] **Google OAuth fixed and live** — Root cause was www/non-www domain mismatch (Vercel was redirecting genericornot.com → www; flipped so www → genericornot.com). Google Cloud redirect URI: `https://genericornot.com/api/auth/callback/google`
- [x] **Facebook OAuth live** — Meta app "Generic or Not" created, published, credentials in Vercel. Callback: `https://genericornot.com/api/auth/callback/facebook`
- [x] **Full-text search migration applied** — 100 rows indexed with tsvector + trigram; auto-update trigger active for new rows; `apply-search-migration.ts` rewritten to handle dollar-quoted SQL
- [x] **Admin promoted** — andrew@seawaydigital.ca → ADMIN (username: andrew-austin-468)
- [x] **Vercel domain fixed** — genericornot.com = Production; www = 308 redirect
- [x] Auth module crash-safe — all providers conditional on env vars
- [x] Sign-in page: server component + `SignInForm` client component; buttons auto-show/hide
- [x] Route-level + root error boundaries
- [x] Admin promotion CLI script (`scripts/promote-admin.ts`)
- [x] Vercel Analytics in layout
- [x] Light editorial theme, all 14 pages, 120 seed comparisons, Canadian products

## Conventions

- Tests colocated in `__tests__/` directories next to source
- All tests must pass before pushing; `npx tsc --noEmit` and `npx eslint src --max-warnings=0` must be clean
- All new comparisons start as PENDING, require admin approval
- One vote per user per comparison (upsert pattern)
- Slugs auto-generated from product names with collision suffix
- Brand-first UX: cards lead with name brand, show generic status as indicator
- `tsconfig.json` excludes `prisma/` directory from TypeScript build checks (seed.ts uses different import patterns)
- CSS uses `@utility` directives in globals.css for custom Tailwind v4 classes
- Navy (`#0d1b4a`) for accent/links. Gray text hierarchy carries a rule, not just a palette:
  **900** headings, **700** body, **600** secondary, **500** meta — and **500 is the floor for
  any text**. `gray-400` (2.85:1) and `gray-300` (1.9:1) fail WCAG AA on the off-white
  background, so they are reserved for borders, dividers, and separators only.
- Use `font-serif` for the Instrument Serif accent. Never `font-[var(--font-instrument)]` —
  Tailwind v4 parses that as a font-weight and the serif silently never applies.
- Sign-in links point to `/auth/signin`, not `/api/auth/signin`
