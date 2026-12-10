'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
type DiscoverCoach = {
  handle: string;
  firstName: string | null;
  lastName: string | null;
  photoURL: string | null;
  trainingFocus: string | null;
  companyLine: string | null;
  landingPath: string;
  specialties: string[];
  primaryProgramName: string | null;
  primaryOfferingLabel: string | null;
};

function coachDisplayName(c: DiscoverCoach): string {
  const n = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
  return n || `@${c.handle}`;
}

type Props = {
  className?: string;
};

/** MVP1: surface published human coaches from Prod athlete_coach_* (not catalogue presets). */
export default function TrainingCoachDiscoverCard({ className = '' }: Props) {
  const [coaches, setCoaches] = useState<DiscoverCoach[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/athlete/coach/discover?limit=6');
        const json = (await res.json()) as { success?: boolean; coaches?: DiscoverCoach[] };
        if (!cancelled && json.success && Array.isArray(json.coaches)) {
          setCoaches(json.coaches);
        }
      } catch {
        if (!cancelled) setCoaches([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className={`rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600 ${className}`}>
        Loading coach options…
      </div>
    );
  }

  if (coaches.length === 0) {
    return null;
  }

  return (
    <section
      className={`rounded-xl border border-slate-200 bg-slate-50/80 p-5 ${className}`}
      aria-labelledby="training-coach-discover-heading"
    >
      <h2 id="training-coach-discover-heading" className="text-base font-bold text-gray-900">
        Want a human coach?
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        Build your plan with GoFast, then connect with a coach for personalized guidance — separate
        from GoFast training levels in the preset picker.
      </p>
      <ul className="mt-4 space-y-3">
        {coaches.slice(0, 3).map((c) => (
          <li key={c.handle}>
            <Link
              href={c.landingPath}
              className="flex items-center gap-3 rounded-lg border border-white bg-white p-3 shadow-sm hover:border-slate-300 transition"
            >
              {c.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.photoURL} alt="" className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
                  {coachDisplayName(c).charAt(0)}
                </div>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-gray-900 truncate">
                  {coachDisplayName(c)}
                </span>
                {c.companyLine ? (
                  <span className="block text-xs text-slate-600 truncate">{c.companyLine}</span>
                ) : null}
                <span className="block text-xs text-gray-600 truncate">
                  {c.specialties?.join(' · ') ||
                    [c.primaryProgramName, c.trainingFocus].filter(Boolean).join(' · ') ||
                    'Coaching offerings'}
                </span>
              </span>
              <span className="text-xs font-semibold text-slate-700 shrink-0">View →</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}