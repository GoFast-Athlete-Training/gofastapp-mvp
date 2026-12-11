'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { signInWithGoogle } from '@/lib/auth';
import api from '@/lib/api';
import { ensureAthleteIdInStorage } from '@/lib/ensure-athlete-session';

type RegistrationSnap = {
  id: string;
  name: string;
  whatYouGet: string | null;
  priceCents: number | null;
  priceDisplay: string | null;
  durationWeeks: number | null;
  coachName: string;
};

function formatUsdFromCents(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    cents / 100,
  );
}

export default function CoachCheckoutPage() {
  const params = useParams<{ registrationId: string }>();
  const router = useRouter();
  const registrationId = params.registrationId;

  const [registration, setRegistration] = useState<RegistrationSnap | null>(null);
  const [loadError, setLoadError] = useState('');
  const [authed, setAuthed] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [starting, setStarting] = useState(false);
  const [payError, setPayError] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthed(!!user);
      setAuthChecked(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!registrationId) return;
    let cancelled = false;
    fetch(`/api/athlete/coach/registrations/${encodeURIComponent(registrationId)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          registration?: RegistrationSnap;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.success || !data.registration) {
          setLoadError(data.error ?? 'This program is not open for checkout.');
          return;
        }
        setRegistration(data.registration);
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load this program.');
      });
    return () => {
      cancelled = true;
    };
  }, [registrationId]);

  const startCheckout = useCallback(async () => {
    if (!registrationId) return;
    setStarting(true);
    setPayError('');
    try {
      await ensureAthleteIdInStorage();
      const origin = window.location.origin;
      const { data } = await api.post(
        `/athlete/coach/registrations/${encodeURIComponent(registrationId)}/checkout`,
        {
          successUrl: `${origin}/coach-checkout/${encodeURIComponent(registrationId)}/success`,
          cancelUrl: `${origin}/coach-checkout/${encodeURIComponent(registrationId)}`,
        },
      );
      if (!data?.success || !data.checkoutUrl) {
        throw new Error(data?.error ?? 'Could not start checkout');
      }
      window.location.href = data.checkoutUrl as string;
    } catch (error) {
      const message =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { error?: string } } }).response?.data?.error
          : error instanceof Error
            ? error.message
            : 'Could not start checkout';
      setPayError(message ?? 'Could not start checkout');
      setStarting(false);
    }
  }, [registrationId]);

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {loadError}
        </p>
      </div>
    );
  }

  if (!registration || !authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-slate-600 border-t-transparent" />
      </div>
    );
  }

  const priceLabel =
    registration.priceDisplay?.trim() ||
    (registration.priceCents != null ? formatUsdFromCents(registration.priceCents) : '—');

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="max-w-lg mx-auto px-4 py-16 space-y-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Coaching checkout
        </p>
        <h1 className="text-3xl font-bold text-slate-900">{registration.name}</h1>
        <p className="text-slate-600">
          With {registration.coachName}
          {registration.durationWeeks ? ` · ${registration.durationWeeks} weeks` : ''}
        </p>
        {registration.whatYouGet ? (
          <p className="text-slate-700 whitespace-pre-wrap">{registration.whatYouGet}</p>
        ) : null}
        <p className="text-2xl font-semibold text-slate-900">{priceLabel}</p>
        <p className="text-sm text-slate-500">
          Payment goes to your coach through Stripe. GoFast holds a platform fee on the charge.
        </p>

        {payError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {payError}
          </div>
        ) : null}

        {authed ? (
          <button
            type="button"
            onClick={() => void startCheckout()}
            disabled={starting}
            className="w-full rounded-xl bg-slate-900 text-white font-semibold py-3 hover:bg-slate-800 disabled:opacity-50"
          >
            {starting ? 'Redirecting to Stripe…' : 'Continue to payment'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full rounded-xl bg-slate-900 text-white font-semibold py-3 hover:bg-slate-800"
          >
            Sign in to pay
          </button>
        )}

        <button
          type="button"
          onClick={() => router.back()}
          className="w-full text-sm text-slate-600 hover:text-slate-900"
        >
          Back
        </button>
      </main>
    </div>
  );
}
