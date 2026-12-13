"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { brandedName } from "@/lib/seo";
import { PHARMA_CATEGORY_SLUGS } from "@/lib/integrity";
import { LIMITS } from "@/lib/limits";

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
              maxLength={LIMITS.productName}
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
              maxLength={LIMITS.brandName}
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
              maxLength={LIMITS.productName}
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
              maxLength={LIMITS.brandName}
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
                maxLength={LIMITS.brandName}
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
                maxLength={LIMITS.productName}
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
                maxLength={LIMITS.storeName}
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
                  max={LIMITS.maxPrice}
                  step="any"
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
                  max={LIMITS.maxPrice}
                  step="any"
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
                maxLength={LIMITS.evidenceContent}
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
