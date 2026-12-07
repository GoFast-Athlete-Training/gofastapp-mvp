'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import api from '@/lib/api';
import ClubManagerShell from '@/components/runclub/manager/ClubManagerShell';
import { clubManagerClubPath, clubManagerHubPath } from '@/lib/club-manager-paths';
import { placeDayLabel, type ClubActivationCard } from '@/lib/activations/types';

function MineInner() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = params.slug as string;
  const createdSlug = searchParams.get('created');
  const [clubName, setClubName] = useState('');
  const [rows, setRows] = useState<ClubActivationCard[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [dash, mine] = await Promise.all([
      api.get(`/runclub/${slug}/leader`),
      api.get(`/runclub/${slug}/leader/activations`),
    ]);
    if (dash.data?.club) setClubName(dash.data.club.name);
    setRows(mine.data?.activations ?? []);
  }, [slug]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace(
          `/signup?mode=club-manager&redirect=${encodeURIComponent(`${clubManagerClubPath(slug, 'activations')}/mine`)}`,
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
  const created = createdSlug ? rows.find((r) => r.slug === createdSlug) : null;

  return (
    <ClubManagerShell clubName={clubName || 'Club'} clubSlug={slug} active="activations">
      <div className="space-y-6">
        <div>
          <Link href={base} className="text-sm font-medium text-sky-700 hover:underline">
            ← Activations
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">My Activations</h1>
        </div>
        {created?.shareUrl ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Share link:{' '}
            <a href={created.shareUrl} target="_blank" rel="noreferrer" className="font-medium underline">
              {created.shareUrl}
            </a>
          </p>
        ) : null}
        {loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
        <div className="grid gap-3">
          {rows.map((row) => (
            <div key={row.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">
                {row.origin === 'CREATED' ? 'Created' : 'Joined'}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-gray-900">{row.name}</h2>
              <p className="mt-1 text-sm text-gray-600">{placeDayLabel(row)}</p>
              {row.description ? (
                <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-gray-700">{row.description}</p>
              ) : null}
              {row.origin === 'CREATED' && row.shareUrl ? (
                <p className="mt-3 text-sm text-gray-500">
                  Share:{' '}
                  <a href={row.shareUrl} target="_blank" rel="noreferrer" className="font-medium text-sky-700 hover:underline">
                    {row.shareUrl}
                  </a>
                </p>
              ) : null}
            </div>
          ))}
        </div>
        {!loading && rows.length === 0 ? (
          <p className="text-sm text-gray-500">This club has not joined or created an activation yet.</p>
        ) : null}
      </div>
    </ClubManagerShell>
  );
}

export default function ClubMineActivationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-gray-600">Loading…</p>}>
      <MineInner />
    </Suspense>
  );
}
