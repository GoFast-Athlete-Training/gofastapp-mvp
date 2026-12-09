"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import api from "@/lib/api";

type PointsTransaction = {
  id: string;
  transactionType: string;
  amountPoints: number;
  eventSlug: string | null;
  source: string;
  createdAt: string;
};

type WalletPayload = {
  balancePoints: number;
  estimatedUsdCents: number | null;
  usdCentsPerPoint: number | null;
  redeemHint: string;
  transactions: PointsTransaction[];
};

function formatUsdFromCents(cents: number | null): string | null {
  if (cents == null) return null;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function labelForTransaction(t: PointsTransaction): string {
  if (t.eventSlug) return t.eventSlug.replace(/\./g, " · ");
  if (t.transactionType === "REDEEMED_POINTS") return "Redeemed";
  return t.source;
}

export function AthleteRewardsPanel({
  compact = false,
  hideDetailsLink = false,
}: {
  compact?: boolean;
  hideDetailsLink?: boolean;
}) {
  const [data, setData] = useState<WalletPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/me/points")
      .then((res) => {
        if (cancelled) return;
        setData(res.data as WalletPayload);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load rewards");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 animate-pulse">
        <div className="h-6 w-32 rounded bg-amber-200/60" />
        <div className="mt-4 h-12 w-24 rounded bg-amber-200/60" />
      </div>
    );
  }

  if (error || !data) {
    return null;
  }

  const usd = formatUsdFromCents(data.estimatedUsdCents);
  const recent = data.transactions.slice(0, compact ? 3 : 8);

  return (
    <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800/80">
            GoFast Rewards
          </p>
          <div className="mt-2 flex items-end gap-2">
            <span className="text-4xl font-bold text-neutral-900">{data.balancePoints}</span>
            <span className="pb-1 text-sm font-medium text-neutral-600">points</span>
          </div>
          {usd ? (
            <p className="mt-1 text-sm text-neutral-600">About {usd} in perks (estimate)</p>
          ) : null}
        </div>
        <span className="text-3xl" aria-hidden>
          🏆
        </span>
      </div>

      {recent.length > 0 ? (
        <ul className="mt-4 space-y-2 border-t border-amber-100 pt-4">
          {recent.map((t) => (
            <li key={t.id} className="flex items-center justify-between text-sm">
              <span className="truncate text-neutral-700">{labelForTransaction(t)}</span>
              <span
                className={
                  t.amountPoints >= 0
                    ? "font-semibold text-emerald-700"
                    : "font-semibold text-neutral-800"
                }
              >
                {t.amountPoints >= 0 ? `+${t.amountPoints}` : t.amountPoints}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 border-t border-amber-100 pt-4 text-sm text-neutral-600">
          RSVP and check in to earn points.
        </p>
      )}

      <p className="mt-4 text-xs leading-5 text-amber-900/90">{data.redeemHint}</p>

      {!compact && !hideDetailsLink ? (
        <Link
          href="/profile/rewards"
          className="mt-4 inline-block text-sm font-semibold text-sky-700 hover:underline"
        >
          View rewards details
        </Link>
      ) : null}
    </section>
  );
}
