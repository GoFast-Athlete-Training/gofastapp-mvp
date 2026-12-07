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

export default function ClubOpportunityDetailPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const oppSlug = params.oppSlug as string;
  const [clubName, setClubName] = useState('');
  const [row, setRow] = useState<PublicOpportunity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    const [dash, opp] = await Promise.all([
      api.get(`/runclub/${slug}/leader`),
      api.get(`/runclub/${slug}/leader/activations/opportunity/${encodeURIComponent(oppSlug)}`),
    ]);
    if (dash.data?.club) setClubName(dash.data.club.name);
    setRow(opp.data?.opportunity ?? null);
  }, [slug, oppSlug]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace(
          `/signup?mode=club-manager&redirect=${encodeURIComponent(`${clubManagerClubPath(slug, 'activations')}/opportunities/${oppSlug}`)}`,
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
  }, [slug, oppSlug, router, load]);

  async function join() {
    setJoining(true);
    setError(null);
    try {
      await api.post(`/runclub/${slug}/leader/activations/join`, { opportunitySlug: oppSlug });
      router.push(`${clubManagerClubPath(slug, 'activations')}/mine`);
    } catch {
      setError('Could not join this activation');
    } finally {
      setJoining(false);
    }
  }

  const base = clubManagerClubPath(slug, 'activations');

  return (
    <ClubManagerShell clubName={clubName || 'Club'} clubSlug={slug} active="activations">
      <div className="space-y-6">
        <Link href={`${base}/opportunities`} className="text-sm font-medium text-sky-700 hover:underline">
          ← Opportunities
        </Link>
        {loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {row ? (
          <>
            <div>
              <h1 className="text-3xl font-semibold text-gray-900">{row.name}</h1>
              <p className="mt-2 text-gray-600">{placeDayLabel(row)}</p>
            </div>
            {row.description ? <p className="whitespace-pre-wrap text-gray-800">{row.description}</p> : null}
            <button
              type="button"
              disabled={joining}
              onClick={() => void join()}
              className="rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {joining ? 'Joining…' : 'Join this activation'}
            </button>
          </>
        ) : null}
      </div>
    </ClubManagerShell>
  );
}
