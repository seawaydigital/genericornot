"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

export interface ModerationEvidence {
  id: string; title: string; content: string; url: string | null; createdAt: string;
  user: { id: string; username: string; banned: boolean; isAdmin: boolean };
  comparison: { slug: string; genericProductName: string; nameBrandProductName: string };
}

export interface SuspendedAccount { id: string; username: string; bannedAt: string; }

interface ModerationPanelProps { initialEvidence: ModerationEvidence[]; initialSuspended: SuspendedAccount[]; }

const JSON_HEADERS = { "Content-Type": "application/json" };

/**
 * Evidence publishes the moment it is submitted, so this is where it gets
 * reviewed: delete an entry, or suspend its author (optionally removing
 * everything they posted).
 */
export function ModerationPanel({ initialEvidence, initialSuspended }: ModerationPanelProps) {
  const [evidence, setEvidence] = useState<ModerationEvidence[]>(initialEvidence);
  const [suspended, setSuspended] = useState<SuspendedAccount[]>(initialSuspended);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(key: string, url: string, init: RequestInit): Promise<Record<string, unknown> | null> {
    setProcessing(key); setError(null);
    try {
      const res = await fetch(url, init);
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Something went wrong"); return null; }
      return data;
    } catch { setError("Network error. Please try again."); return null; } finally { setProcessing(null); }
  }

  async function handleDelete(id: string) {
    const data = await send(id, `/api/admin/evidence/${id}`, { method: "DELETE" });
    if (data) setEvidence((prev) => prev.filter((e) => e.id !== id));
  }

  async function handleSuspend(entry: ModerationEvidence, removeEvidence: boolean) {
    const { id: userId, username } = entry.user;
    const data = await send(entry.id, `/api/admin/users/${userId}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ banned: true, removeEvidence }) });
    if (!data) return;
    const account = data.user as { bannedAt: string };
    setConfirmingId(null);
    setEvidence((prev) => removeEvidence
      ? prev.filter((e) => e.user.id !== userId)
      : prev.map((e) => (e.user.id === userId ? { ...e, user: { ...e.user, banned: true } } : e)));
    setSuspended((prev) => [{ id: userId, username, bannedAt: account.bannedAt }, ...prev.filter((a) => a.id !== userId)]);
  }

  async function handleUnsuspend(account: SuspendedAccount) {
    const data = await send(account.id, `/api/admin/users/${account.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ banned: false }) });
    if (!data) return;
    setSuspended((prev) => prev.filter((a) => a.id !== account.id));
    setEvidence((prev) => prev.map((e) => (e.user.id === account.id ? { ...e, user: { ...e.user, banned: false } } : e)));
  }

  function formatDate(date: string) {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(date));
  }

  return (
    <div className="space-y-10">
      {error && (<div role="alert" className="bg-red-50 rounded-xl p-4 text-red-600 text-sm">{error}</div>)}

      <section aria-labelledby="recent-evidence-heading" className="space-y-4">
        <div>
          <h2 id="recent-evidence-heading" className="text-lg font-semibold text-gray-900">Recent Evidence</h2>
          <p className="text-gray-500 text-sm mt-1">Evidence goes live as soon as it is submitted. Newest first.</p>
        </div>

        {evidence.length === 0 ? (
          <div className="glass rounded-2xl p-6 text-center text-gray-500 text-sm">No evidence yet.</div>
        ) : (
          <ul className="space-y-4">
            {evidence.map((entry) => (
              <li key={entry.id} className="glass rounded-2xl p-5 space-y-3">
                <div>
                  <h3 className="text-gray-900 font-semibold text-sm">{entry.title}</h3>
                  <p className="text-gray-600 text-sm mt-1 whitespace-pre-line line-clamp-4">{entry.content}</p>
                  {entry.url && (<p className="text-gray-500 text-xs mt-1 break-all">Link: {entry.url}</p>)}
                  <div className="flex items-center gap-2 mt-2 flex-wrap text-xs text-gray-500">
                    <span>by @{entry.user.username}</span>
                    {entry.user.banned && (<span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">Suspended</span>)}
                    <span>&middot;</span>
                    <Link href={`/compare/${entry.comparison.slug}`} className="transition-colors hover:text-[#0d1b4a]">{entry.comparison.genericProductName} vs {entry.comparison.nameBrandProductName}</Link>
                    <span>&middot;</span>
                    <span>{formatDate(entry.createdAt)}</span>
                  </div>
                </div>

                {confirmingId === entry.id ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm text-gray-700">Suspend @{entry.user.username}?</span>
                    <Button variant="secondary" size="sm" loading={processing === entry.id} onClick={() => handleSuspend(entry, false)} disabled={processing !== null}>Suspend only</Button>
                    <Button variant="secondary" size="sm" onClick={() => handleSuspend(entry, true)} disabled={processing !== null} className="text-red-600 hover:text-red-700 border-red-200">Suspend and remove all their evidence</Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmingId(null)} disabled={processing !== null}>Cancel</Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button variant="secondary" size="sm" loading={processing === entry.id} onClick={() => handleDelete(entry.id)} disabled={processing !== null} className="text-red-600 hover:text-red-700 border-red-200">Delete</Button>
                    {!entry.user.isAdmin && !entry.user.banned && (
                      <Button variant="ghost" size="sm" onClick={() => setConfirmingId(entry.id)} disabled={processing !== null}>Suspend author</Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="suspended-accounts-heading" className="space-y-4">
        <div>
          <h2 id="suspended-accounts-heading" className="text-lg font-semibold text-gray-900">Suspended Accounts</h2>
          <p className="text-gray-500 text-sm mt-1">Suspended accounts can still read the site but cannot vote, submit, flag, or post evidence.</p>
        </div>

        {suspended.length === 0 ? (
          <p className="text-gray-500 text-sm">No suspended accounts.</p>
        ) : (
          <ul className="space-y-2">
            {suspended.map((account) => (
              <li key={account.id} className="glass rounded-2xl p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-gray-900 text-sm font-medium">@{account.username}</p>
                  <p className="text-gray-500 text-xs">Suspended {formatDate(account.bannedAt)}</p>
                </div>
                <Button variant="secondary" size="sm" loading={processing === account.id} onClick={() => handleUnsuspend(account)} disabled={processing !== null}>Unsuspend</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
