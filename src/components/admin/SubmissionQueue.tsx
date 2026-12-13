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
