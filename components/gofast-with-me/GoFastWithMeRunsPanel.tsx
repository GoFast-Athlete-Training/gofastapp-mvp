'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Route } from 'lucide-react';
import api from '@/lib/api';
import type { ContainerHubPayload } from '@/lib/gofast-with-me/container-hub-service';
import { formatCityRunDateInZone } from '@/lib/city-run/city-run-zoned-format';

type Props = {
  athleteId: string;
  publicSlug: string;
  /** Compact block for Runs workspace — no page header or plan footer. */
  embedded?: boolean;
  /** Show host-without-plan links when there is no active plan week picker. */
  showNoPlanFallback?: boolean;
};

export default function GoFastWithMeRunsPanel({
  athleteId,
  publicSlug,
  embedded = false,
  showNoPlanFallback = false,
}: Props) {
  const [hub, setHub] = useState<ContainerHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const slug = publicSlug.trim();
      if (!slug) throw new Error('Missing public slug');
      const res = await api.get(`/athlete/public/${encodeURIComponent(slug)}/community`);
      if (res.data?.success && res.data.community) {
        setHub(res.data.community as ContainerHubPayload);
      } else {
        throw new Error(res.data?.error || 'Could not load runs');
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } }; message?: string };
      setError(e.response?.data?.error || e.message || 'Could not load runs');
    } finally {
      setLoading(false);
    }
  }, [publicSlug]);

  void athleteId;

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const runs = hub?.upcomingRuns ?? [];

  return (
    <section id="runs" className={embedded ? 'space-y-4' : 'space-y-8'}>
      {!embedded ? (
        <div>
          <h2 className="text-lg font-bold text-gray-900">Runs</h2>
          <p className="text-sm text-gray-600 mt-1">
            Host joinable runs for your audience. Followers RSVP through GoRun.
          </p>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <Route className="h-5 w-5 text-orange-600 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Hosted runs</h3>
            <p className="text-xs text-gray-600 mt-1">
              Upcoming join-me runs followers can RSVP to from your member hub.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-gray-500">Loading upcoming runs…</p>
        ) : runs.length > 0 ? (
          <ul className="space-y-2">
            {runs.map((r) => (
              <li key={r.id}>
                <Link
                  href={r.gorunPath.startsWith('/') ? r.gorunPath : `/${r.gorunPath}`}
                  className="block rounded-xl border border-gray-200 bg-white p-3 text-sm hover:border-orange-300 transition"
                >
                  <span className="font-medium text-gray-900">{r.title}</span>
                  <span className="block text-gray-500 mt-1">
                    {formatCityRunDateInZone(r.runDay, r.timezone, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                    {r.meetUpPoint ? ` · ${r.meetUpPoint}` : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-600 rounded-lg border border-dashed border-orange-200 bg-white/60 p-4">
            {showNoPlanFallback
              ? 'No upcoming hosted runs yet. Host without a plan below, or pick a workout from your plan above.'
              : 'No upcoming hosted runs yet. Pick a workout above to invite followers — e.g. a Saturday long run.'}
          </p>
        )}

        {showNoPlanFallback ? (
          <p className="text-xs text-gray-500 pt-1 border-t border-orange-100">
            No plan this week?{' '}
            <Link href="/host-a-run" className="font-semibold text-orange-700 hover:underline">
              Host a public run
            </Link>
            {' · '}
            <Link
              href="/workouts/create?back=/profile/gofast-page"
              className="font-semibold text-gray-700 hover:underline"
            >
              Build a run
            </Link>
          </p>
        ) : null}
      </div>
    </section>
  );
}
