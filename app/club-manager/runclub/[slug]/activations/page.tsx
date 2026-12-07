'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import api from '@/lib/api';
import ClubManagerShell from '@/components/runclub/manager/ClubManagerShell';
import { clubManagerClubPath, clubManagerHubPath } from '@/lib/club-manager-paths';

export default function ClubActivationsHubPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const [clubName, setClubName] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace(
          `/signup?mode=club-manager&redirect=${encodeURIComponent(clubManagerClubPath(slug, 'activations'))}`,
        );
        return;
      }
      try {
        const dash = await api.get(`/runclub/${slug}/leader`);
        if (dash.data?.club) setClubName(dash.data.club.name);
      } catch {
        router.replace(clubManagerHubPath());
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, [slug, router]);

  const base = clubManagerClubPath(slug, 'activations');
  const doors = [
    {
      title: 'Opportunities',
      description: 'Browse activations GoFast is putting on. Join one for this club.',
      href: `${base}/opportunities`,
    },
    {
      title: 'Create',
      description: 'Create a club activation and share a public link.',
      href: `${base}/new`,
    },
    {
      title: 'My Activations',
      description: 'Activations this club joined or created.',
      href: `${base}/mine`,
    },
  ];

  return (
    <ClubManagerShell clubName={clubName || 'Club'} clubSlug={slug} active="activations">
      {loading ? (
        <p className="text-gray-600">Loading…</p>
      ) : (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Activations</h1>
            <p className="mt-2 text-gray-600">
              Explore opportunities or create one for {clubName || 'this club'}.
            </p>
          </div>
          <div className="grid gap-3">
            {doors.map((door) => (
              <Link
                key={door.href}
                href={door.href}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm hover:border-sky-200"
              >
                <h2 className="text-lg font-semibold text-gray-900">{door.title}</h2>
                <p className="mt-1 text-sm text-gray-600">{door.description}</p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </ClubManagerShell>
  );
}
