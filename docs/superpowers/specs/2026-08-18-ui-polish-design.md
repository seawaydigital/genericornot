# UI Polish & Usability Pass — Design

**Date:** 2026-08-18
**Branch:** `claude/ui-polish-usability-7534d3`
**Scope:** Craft + usability pass. Keep the navy/off-white editorial identity; fix correctness
and accessibility defects; rework the components that carry the product.

## Problems found (verified in the running app, not inferred)

| # | Problem | Evidence |
|---|---------|----------|
| 1 | Brand serif never renders | `font-[var(--font-instrument)]` is parsed by Tailwind v4 as a *font-weight*, not a family. `--font-instrument` is correctly defined as `"Instrument Serif"`, but computed `font-family` on the logo and hero headline is `DM Sans`. Affects 4 call sites. |
| 2 | Three nested `<main>` elements on the homepage | `layout.tsx` renders `<main>`, and page components render their own. Invalid HTML; ambiguous landmark for screen readers. |
| 3 | Contrast failures at scale | `text-gray-400` (#9ca3af) = 2.85:1 and `text-gray-300` = 1.9:1 on the off-white background. Both fail WCAG AA (4.5:1). 72 occurrences across the app, on real text: footer links, card meta, vote counts, price disclaimer. |
| 4 | No `prefers-reduced-motion` support | `animate-fade-up` runs unconditionally on hero elements. |
| 5 | Account menu is hover-only | `hidden group-hover:block` — unreachable by keyboard, unusable on touch. |
| 6 | Duplicate nav links | `Explore` and `Categories` both target `/categories`. |
| 7 | `/top-rated` and `/new` are orphaned | No link to either page exists anywhere in the app. |
| 8 | No focus-visible system | Only `Button` has a ring, and it uses `focus:`, so it also fires on mouse click. |
| 9 | `Card`'s `onClick` variant is a keyboard trap | `role="button"` + `tabIndex={0}` with no key handler: focusable but not activatable. |
| 10 | Mobile nav has no search | Search lives only in the desktop-only right-hand cluster. |
| 11 | `ProductCard` buries its subject | The generic product — the thing being decided about — is 12px `gray-400` at the card's bottom edge. Both prices are never shown together. |
| 12 | Comparison page duplicates itself | An inline 3-up vote grid repeats the sidebar `VoteBreakdown`; signed-out vote card nests `glass` inside `glass` (double border); no breadcrumb back to the category. |

## Design

### Foundations — `globals.css`, `layout.tsx`

- **Font mapping.** Register `--font-sans` / `--font-serif` in `@theme inline`, then replace all four
  `font-[var(--font-instrument)]` call sites with `font-serif`.
- **Gray scale gets a rule, not just a palette.** 900 headings · 700 body · 600 secondary ·
  500 meta (floor for any text) · 400/300 borders and dividers only. Sweep all 72 occurrences.
- **Global `:focus-visible`** via `:where(...)` so specificity stays 0 and components can override.
- **`prefers-reduced-motion`** block neutralizing animation, transition, and smooth scroll.
- **Skip-to-content link**; `layout.tsx` owns the single `<main id="main-content">`, pages return `<div>`.

### Components

- **ProductCard** restructured to lead with the name brand, then verdict + savings, then the
  generic and its price on a footer row at readable weight.
- **Navbar**: drop the duplicate; surface `Top Rated` and `New`; click-driven account menu with
  `aria-expanded`, Escape, and outside-click; search in the mobile menu; active-route highlighting.
- **SearchBar**: `aria-label`, clear button, labelled chip row.
- **EmptyState**: one component replacing three ad-hoc bare-paragraph empty states.
- **Comparison page**: breadcrumbs, drop the duplicated vote grid, fix the nested `glass`.
- **Card**: keep the tested `onClick` API, add Enter/Space activation.
- **Button**: `focus:` → `focus-visible:`, `aria-busy` while loading.

## Testing

Baseline is 40 files / 349 tests green. Navbar tests currently assert the duplicate
`Explore`/`Categories` links, so they encode problem #6 and must be updated alongside the fix.
New tests cover the restructured card, the click-driven menu, and the empty state.

Verification: full suite green, `npm run build` clean, and live browser checks of
home / comparison / category / search at desktop and mobile widths.
