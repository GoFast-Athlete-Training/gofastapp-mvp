'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import api from '@/lib/api';
import ClubManagerShell from '@/components/runclub/manager/ClubManagerShell';
import { clubManagerClubPath, clubManagerHubPath } from '@/lib/club-manager-paths';

export default function ClubCreateActivationPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const [clubName, setClubName] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [proposedDay, setProposedDay] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace(
          `/signup?mode=club-manager&redirect=${encodeURIComponent(`${clubManagerClubPath(slug, 'activations')}/new`)}`,
        );
        return;
      }
      try {
        const dash = await api.get(`/runclub/${slug}/leader`);
        if (dash.data?.club) setClubName(dash.data.club.name);
      } catch {
        router.replace(clubManagerHubPath());
      }
    });
    return () => unsub();
  }, [slug, router]);

  const base = clubManagerClubPath(slug, 'activations');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post(`/runclub/${slug}/leader/activations`, {
        name,
        description,
        proposedDay: proposedDay || null,
        city: city || null,
        state: state || null,
      });
      const createdSlug = res.data?.activation?.slug as string | undefined;
      router.push(createdSlug ? `${base}/mine?created=${encodeURIComponent(createdSlug)}` : `${base}/mine`);
    } catch {
      setError('Could not create activation');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ClubManagerShell clubName={clubName || 'Club'} clubSlug={slug} active="activations">
      <div className="space-y-6">
        <div>
          <Link href={base} className="text-sm font-medium text-sky-700 hover:underline">
            ← Activations
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">Create activation</h1>
        </div>
        <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
          <label className="block text-sm font-medium text-gray-800">
            Name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm font-medium text-gray-800">
            Description
            <textarea
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium text-gray-800">
              Day
              <input
                type="date"
                value={proposedDay}
                onChange={(e) => setProposedDay(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium text-gray-800">
              City
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium text-gray-800">
              State
              <input
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
          >
            {busy ? 'Saving…' : 'Create'}
          </button>
        </form>
      </div>
    </ClubManagerShell>
  );
}
