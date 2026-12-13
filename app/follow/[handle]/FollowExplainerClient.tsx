'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { athleteCommunityPath } from '@/lib/gofast-with-me/athlete-community-routes';

type Props = { handle: string };

type FollowState = {
  target?: {
    displayName: string;
    slug: string;
    gofastHandle: string | null;
  };
  isFollowing?: boolean;
  isSelf?: boolean;
};

export default function FollowExplainerClient({ handle }: Props) {
  const [state, setState] = useState<FollowState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get(`/follow/${encodeURIComponent(handle)}`);
        if (!cancelled) setState(res.data);
      } catch {
        if (!cancelled) setError('This athlete is not available to follow.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [handle]);

  const onFollow = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/follow/${encodeURIComponent(handle)}`);
      const slug = state?.target?.slug ?? handle;
      const community = athleteCommunityPath(slug);
      window.location.href = community;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not follow');
      setBusy(false);
    }
  };

  if (error && !state?.target) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-gray-600">{error}</p>
      </div>
    );
  }

  if (!state?.target) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center text-gray-500">Loading…</div>
    );
  }

  const { target, isFollowing, isSelf } = state;

  if (isSelf) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-semibold">That&apos;s you</h1>
        <Link href="/profile" className="text-sky-700 underline">
          Open your profile
        </Link>
      </div>
    );
  }

  if (isFollowing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-semibold">You&apos;re already following {target.displayName}</h1>
        <Link href={athleteCommunityPath(target.slug)} className="text-sky-700 underline">
          Go to their community
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-16 space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900">
        Follow {target.displayName} on GoFast
      </h1>
      <p className="text-gray-600">
        See their training journey, upcoming runs, and join the conversation in their GoFast With Me
        community.
      </p>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={onFollow}
        className="w-full rounded-lg bg-gray-900 px-4 py-3 text-white font-medium disabled:opacity-60"
      >
        {busy ? 'Following…' : 'Follow'}
      </button>
    </div>
  );
}