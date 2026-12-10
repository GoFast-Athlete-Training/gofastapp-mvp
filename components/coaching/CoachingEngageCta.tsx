'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';

const INTENT_KEY = 'gofast_coaching_intent';

type Props = {
  coachHandle: string;
  offeringId?: string | null;
  discoveryCallUrl?: string | null;
  offeringName?: string | null;
};

export function saveCoachingIntent(coachHandle: string, offeringId?: string | null) {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(
    INTENT_KEY,
    JSON.stringify({ coachHandle, offeringId: offeringId ?? null })
  );
}

export function readCoachingIntent(): { coachHandle: string; offeringId: string | null } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { coachHandle?: string; offeringId?: string | null };
    if (!parsed.coachHandle) return null;
    return { coachHandle: parsed.coachHandle, offeringId: parsed.offeringId ?? null };
  } catch {
    return null;
  }
}

export function clearCoachingIntent() {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(INTENT_KEY);
}

/** Action-level auth for in-app engage; external discovery URL stays a plain link. */
export default function CoachingEngageCta({
  coachHandle,
  offeringId,
  discoveryCallUrl,
  offeringName,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [authed, setAuthed] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthed(!!user);
      setChecked(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const intent = readCoachingIntent();
    if (!intent || intent.coachHandle !== coachHandle) return;
    if (!checked || !authed) return;
    clearCoachingIntent();
    const el = intent.offeringId
      ? document.getElementById(`offering-${intent.offeringId}`)
      : null;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [authed, checked, coachHandle]);

  const external = discoveryCallUrl?.trim() || null;

  const startEngage = () => {
    saveCoachingIntent(coachHandle, offeringId);
    const redirect = encodeURIComponent(
      `/coaching/${encodeURIComponent(coachHandle)}${
        offeringId ? `?offering=${encodeURIComponent(offeringId)}` : ''
      }`
    );
    router.push(`/explainer?redirect=${redirect}`);
  };

  const highlightId = searchParams.get('offering');
  const isHighlighted = offeringId && highlightId === offeringId;

  if (external) {
    return (
      <a
        href={external}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
      >
        {offeringName ? `Book — ${offeringName}` : 'Schedule a call'}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (authed) return;
        startEngage();
      }}
      className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold ${
        isHighlighted
          ? 'bg-amber-100 text-amber-900 ring-2 ring-amber-400'
          : 'bg-slate-900 text-white hover:bg-slate-800'
      }`}
    >
      {authed ? (
        <span>Signed in — your coach can add you from their roster</span>
      ) : (
        <span>{offeringName ? `Get started — ${offeringName}` : 'Sign in to engage'}</span>
      )}
    </button>
  );
}