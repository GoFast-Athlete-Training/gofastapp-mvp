'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import api from '@/lib/api';
import ClubManagerShell from '@/components/runclub/manager/ClubManagerShell';
import { clubManagerClubPath, clubManagerHubPath } from '@/lib/club-manager-paths';
import type { PublicOpportunity } from '@/lib/activations/types';
import { placeDayLabel } from '@/lib/activations/types';

export default function ClubOpportunitiesPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const [clubName, setClubName] = useState('');
  const [rows, setRows] = useState<PublicOpportunity[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [dash, opps] = await Promise.all([
      api.get(`/runclub/${slug}/leader`),
      api.get(`/runclub/${slug}/leader/activations/opportunities`),
    ]);
    if (dash.data?.club) setClubName(dash.data.club.name);
    setRows(opps.data?.opportunities ?? []);
  }, [slug]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace(
          `/signup?mode=club-manager&redirect=${encodeURIComponent(`${clubManagerClubPath(slug, 'activations')}/opportunities`)}`,
        );
        return;
      }
      try {
        await load();
      } catch {
        router.replace(clubManagerHubPath());
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, [slug, router, load]);

  const base = clubManagerClubPath(slug, 'activations');

  return (
    <ClubManagerShell clubName={clubName || 'Club'} clubSlug={slug} active="activations">
      <div className="space-y-6">
        <div>
          <Link href={base} className="text-sm font-medium text-sky-700 hover:underline">
            ← Activations
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">Opportunities</h1>
        </div>
        {loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
        <div className="grid gap-3">
          {rows.map((row) => (
            <div key={row.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">{row.name}</h2>
              <p className="mt-1 text-sm text-gray-600">{placeDayLabel(row)}</p>
              {row.description ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{row.description}</p>
              ) : null}
              <Link
                href={`${base}/opportunities/${encodeURIComponent(row.slug)}`}
                className="mt-4 inline-flex rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Join this activation
              </Link>
            </div>
          ))}
        </div>
        {!loading && rows.length === 0 ? (
          <p className="text-sm text-gray-500">No activation opportunities yet.</p>
        ) : null}
      </div>
    </ClubManagerShell>
  );
}
