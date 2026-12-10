'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DiscoverableCoach } from '@/lib/athlete-coach/discover-published-coaches';

function coachDisplayName(c: DiscoverableCoach): string {
  const n = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
  return n || `@${c.handle}`;
}

export default function CoachingDiscoverGrid() {
  const [coaches, setCoaches] = useState<DiscoverableCoach[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/athlete/coach/discover?limit=24');
        const json = (await res.json()) as { success?: boolean; coaches?: DiscoverableCoach[] };
        if (!cancelled && json.success && Array.isArray(json.coaches)) {
          setCoaches(json.coaches);
        } else if (!cancelled) {
          setCoaches([]);
        }
      } catch {
        if (!cancelled) setError('Could not load coaches.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <p className="text-sm text-slate-600">Loading coaches…</p>;
  }
  if (error) {
    return <p className="text-sm text-red-600">{error}</p>;
  }
  if (coaches.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        No published coaches yet. Check back soon.
      </p>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {coaches.map((c) => (
        <li key={c.handle}>
          <Link
            href={c.landingPath}
            className="flex gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-300 transition"
          >
            {c.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.photoURL} alt="" className="w-14 h-14 rounded-full object-cover shrink-0" />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-slate-200 text-lg font-semibold text-slate-700">
                {coachDisplayName(c).charAt(0)}
              </div>
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900 truncate">
                {coachDisplayName(c)}
              </span>
              {c.companyLine ? (
                <span className="block text-sm text-slate-600 truncate">{c.companyLine}</span>
              ) : null}
              <span className="block text-xs text-slate-500 mt-1 truncate">
                {c.specialties.join(' · ') ||
                  c.primaryProgramName ||
                  'Coaching offerings'}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}