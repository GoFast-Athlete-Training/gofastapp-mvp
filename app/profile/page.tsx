'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import api from '@/lib/api';
import { LocalStorageAPI } from '@/lib/localstorage';
import Link from 'next/link';
import MissingPaceBanner from '@/components/profile/MissingPaceBanner';
import PersonalCommunityCard from '@/components/profile/PersonalCommunityCard';
import { AthleteRewardsPanel } from '@/components/profile/AthleteRewardsPanel';

import { athletePublicLandingUrl } from '@/lib/gofast-with-me/athlete-community-routes';
import {
  CONTENT_BUILDER_LABEL,
  CONTENT_BUILDER_PATH,
  GOFAST_LINKS_LABEL,
  GOFAST_LINKS_PATH,
} from '@/lib/athlete/community-nav';
import { formatFiveKPacePerMile } from '@/utils/formatPace';

type PublicGoalPayload = {
  trainingSummary: {
    planName: string;
    startDate: string;
    totalWeeks: number;
    raceName: string | null;
  } | null;
  primaryChasingGoal: {
    id: string;
    name: string | null;
    distance: string;
    goalTime: string | null;
    targetByDate: string;
    raceName: string | null;
    raceSlug: string | null;
  } | null;
};

type ActiveGoalSummary = {
  id: string;
  name: string | null;
  goalTime: string | null;
  targetByDate: string;
  athlete_race: { name: string; raceDate: string } | null;
};

export default function ProfilePage() {
  const router = useRouter();
  const [athleteProfile, setAthleteProfile] = useState<Record<string, unknown> | null>(null);
  const [publicExtras, setPublicExtras] = useState<PublicGoalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeGoalSummary, setActiveGoalSummary] = useState<ActiveGoalSummary | null>(null);

  /** Legacy deep links: profile?goalRace=uuid sent users here to edit — now own the flow on /goals */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const g = new URLSearchParams(window.location.search).get('goalRace')?.trim();
    if (!g) return;
    router.replace(`/goals?raceRegistryId=${encodeURIComponent(g)}`);
  }, [router]);

  useEffect(() => {
    const id = LocalStorageAPI.getAthleteId();
    if (!id) {
      router.replace('/welcome');
      setLoading(false);
      return;
    }
    api
      .get(`/athlete/${id}`)
      .then((res) => {
        if (res.data?.athlete) setAthleteProfile(res.data.athlete);
      })
      .catch(() => router.replace('/welcome'))
      .finally(() => setLoading(false));

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) router.replace('/signup');
    });

    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ goals: ActiveGoalSummary[] }>('/goals?status=ACTIVE')
      .then((res) => {
        if (cancelled) return;
        const g = res.data?.goals?.[0] ?? null;
        setActiveGoalSummary(g);
      })
      .catch(() => {
        if (!cancelled) setActiveGoalSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handle = typeof athleteProfile?.gofastHandle === 'string' ? athleteProfile.gofastHandle : '';

  useEffect(() => {
    if (!handle) {
      setPublicExtras(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/athlete/public/${encodeURIComponent(handle)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setPublicExtras({
          trainingSummary: data.trainingSummary ?? null,
          primaryChasingGoal: data.primaryChasingGoal ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setPublicExtras(null);
      });
    return () => {
      cancelled = true;
    };
  }, [handle]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
      </div>
    );
  }

  if (!athleteProfile) {
    return (
      <div className="py-12">
        <p className="text-gray-600">Please sign in</p>
      </div>
    );
  }

  const firstName = String(athleteProfile.firstName ?? '');
  const lastName = String(athleteProfile.lastName ?? '');
  const photoURL = athleteProfile.photoURL as string | undefined;
  const bio = athleteProfile.bio as string | undefined;
  const instagram = athleteProfile.instagram as string | undefined;
  const city = athleteProfile.city as string | undefined;
  const state = athleteProfile.state as string | undefined;
  const primarySport = athleteProfile.primarySport as string | undefined;
  const birthday = athleteProfile.birthday as string | Date | null | undefined;
  const gender = athleteProfile.gender as string | undefined;
  const phoneNumber = athleteProfile.phoneNumber as string | undefined;
  const email = athleteProfile.email as string | undefined;
  const fiveKPace = athleteProfile.fiveKPace as string | undefined;
  const athleteId = athleteProfile.id as string | undefined;
  const calculateAge = (b: string | Date | null | undefined) => {
    if (!b) return null;
    const birthDate = new Date(b);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const age = calculateAge(birthday);
  const liveGoFastUrl = handle ? athletePublicLandingUrl(handle) : null;

  const pill = (label: string, done: boolean) => (
    <span
      key={label}
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
        done ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
      }`}
    >
      {done ? '✓ ' : '○ '}
      {label}
    </span>
  );

  return (
    <div className="max-w-4xl">
      <Link
        href="/athlete-home"
        className="inline-block text-sm font-medium text-orange-600 hover:text-orange-700 mb-4"
      >
        ← Home
      </Link>
      <MissingPaceBanner fiveKPace={fiveKPace} />

      <div className="mb-8">
        <AthleteRewardsPanel compact />
      </div>

      {/* Hero */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-6 mb-10 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="flex-shrink-0">
          <div className="w-24 h-24 sm:w-28 sm:h-28 bg-gradient-to-br from-orange-400 to-orange-600 rounded-full flex items-center justify-center overflow-hidden shadow-md ring-4 ring-orange-50">
            {photoURL ? (
              <img src={photoURL} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-3xl sm:text-4xl text-white font-bold">
                {firstName ? firstName[0].toUpperCase() : '👤'}
              </span>
            )}
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 truncate">
            {firstName && lastName ? `${firstName} ${lastName}` : 'Your profile'}
          </h1>
          <p className="text-gray-600 mt-1">
            @{handle || 'set_handle'} · {city || state ? [city, state].filter(Boolean).join(', ') : 'Add location'}
          </p>
          <p className="text-xs text-gray-500 mt-2 max-w-md">
            Your public profile — face, handle, and bio people see when they tap you in the app.
          </p>
          {fiveKPace?.trim() ? (
            <p className="text-sm text-gray-500 mt-2">
              5K pace:{" "}
              <span className="font-semibold text-gray-800">
                {formatFiveKPacePerMile(fiveKPace) ?? fiveKPace.trim()}
              </span>
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 mt-4">
            <button
              type="button"
              onClick={() => router.push('/athlete-edit-profile')}
              className="bg-orange-500 text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-orange-600 shadow-sm"
            >
              Edit profile
            </button>
            <button
              type="button"
              onClick={() => router.push('/profile/training')}
              className="border border-orange-300 bg-orange-50 text-orange-900 px-4 py-2 rounded-lg font-semibold text-sm hover:bg-orange-100"
            >
              Training preferences
            </button>
            <button
              type="button"
              onClick={() => router.push('/athlete-edit-profile?tab=about-you')}
              className="border border-gray-200 text-gray-800 px-4 py-2 rounded-lg font-semibold text-sm hover:bg-gray-50"
            >
              Edit about you
            </button>
            <button
              type="button"
              onClick={() => router.push(CONTENT_BUILDER_PATH)}
              className="border border-orange-200 text-orange-800 px-4 py-2 rounded-lg font-semibold text-sm hover:bg-orange-50"
            >
              {CONTENT_BUILDER_LABEL}
            </button>
            {liveGoFastUrl ? (
              <a
                href={liveGoFastUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center border border-gray-200 text-gray-800 px-4 py-2 rounded-lg font-semibold text-sm hover:bg-gray-50"
              >
                View live page
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <section
        id="profile-race-goal"
        className="scroll-mt-24 rounded-2xl border border-orange-100 bg-orange-50/40 p-4 sm:p-6 mb-10 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Your race goal</h2>
            <p className="text-sm text-gray-600 mt-1 max-w-xl">
              Set and update your goal on the Goal tab — here you only see a quick summary.
            </p>
          </div>
          <Link
            href="/goals"
            className="shrink-0 inline-flex justify-center rounded-lg bg-orange-500 text-white px-4 py-2 text-sm font-semibold hover:bg-orange-600"
          >
            Open Goal →
          </Link>
        </div>
        {activeGoalSummary ? (
          <div className="mt-4 rounded-xl border border-orange-200/80 bg-white/90 p-4 text-sm text-gray-800">
            <p className="font-semibold text-gray-900">
              {activeGoalSummary.athlete_race?.name?.trim() ||
                activeGoalSummary.name?.trim() ||
                'Active goal'}
            </p>
            {activeGoalSummary.goalTime ? (
              <p className="mt-1">
                Target time:{' '}
                <span className="font-mono font-semibold">{activeGoalSummary.goalTime}</span>
              </p>
            ) : (
              <p className="mt-1 text-gray-600">Add a finish time on the Goal page to build your plan.</p>
            )}
            <p className="mt-1 text-gray-600">
              Race day:{' '}
              {new Date(
                activeGoalSummary.athlete_race?.raceDate || activeGoalSummary.targetByDate
              ).toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-700">
            No active goal yet.{' '}
            <Link href="/goals" className="font-semibold text-orange-700 hover:underline">
              Set your race goal
            </Link>
            .
          </p>
        )}
      </section>

      <div className="space-y-10">
        {/* Public profile summary */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-gray-900">Your public profile</h2>
          <p className="text-sm text-gray-600 mt-1 max-w-xl">
            Built from how you train, host runs, and follow others — goal, plan, and upcoming runs show
            automatically when you use GoFast. Followers get Chatter after they follow you.
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            {pill('Photo', !!photoURL)}
            {pill('Handle', !!handle)}
            {pill('Bio', !!(bio && bio.trim()))}
            {pill('Instagram', !!(instagram && instagram.trim()))}
            {pill('Location', !!(city || state))}
            {pill('Sport', !!primarySport)}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={() => router.push('/athlete-edit-profile')}
              className="text-sm font-semibold text-orange-600 hover:text-orange-700"
            >
              Edit identity →
            </button>
            {liveGoFastUrl ? (
              <a
                href={liveGoFastUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-gray-700 hover:text-gray-900"
              >
                View public page →
              </a>
            ) : null}
            {handle ? (
              <Link
                href={GOFAST_LINKS_PATH}
                className="text-sm font-semibold text-gray-700 hover:text-gray-900"
              >
                {GOFAST_LINKS_LABEL} (bio link page) →
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => router.push('/profile/share')}
              className="text-sm font-semibold text-gray-700 hover:text-gray-900"
            >
              Share hub →
            </button>
          </div>
          <details className="mt-5 rounded-lg border border-dashed border-gray-200 bg-gray-50/80 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-gray-800">
              Advanced: {CONTENT_BUILDER_LABEL}
            </summary>
            <p className="mt-2 text-sm text-gray-600">
              Optional story, reflections, think pieces, and routes — not required for MVP1 public
              profile.
            </p>
            <button
              type="button"
              onClick={() => router.push(CONTENT_BUILDER_PATH)}
              className="mt-2 text-sm font-semibold text-orange-600 hover:text-orange-700"
            >
              Open {CONTENT_BUILDER_LABEL} →
            </button>
          </details>
        </section>

        {athleteId ? (
          <PersonalCommunityCard athleteId={athleteId} gofastHandle={handle || null} />
        ) : null}

        {/* Goal / training (public API) */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-gray-900 mb-2">Goal & training</h2>
          {!publicExtras && handle ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : publicExtras?.trainingSummary ? (
            <div className="text-sm text-gray-700 space-y-1">
              <p className="font-semibold text-gray-900">{publicExtras.trainingSummary.planName}</p>
              <p>
                {publicExtras.trainingSummary.totalWeeks} weeks · started{' '}
                {new Date(publicExtras.trainingSummary.startDate).toLocaleDateString()}
              </p>
              {publicExtras.trainingSummary.raceName ? (
                <p>Race: {publicExtras.trainingSummary.raceName}</p>
              ) : null}
            </div>
          ) : publicExtras?.primaryChasingGoal ? (
            <div className="text-sm text-gray-700 space-y-1">
              <p className="font-semibold text-gray-900">
                {publicExtras.primaryChasingGoal.name || 'Chasing goal'}
              </p>
              <p>
                {publicExtras.primaryChasingGoal.distance}
                {publicExtras.primaryChasingGoal.goalTime
                  ? ` · target ${publicExtras.primaryChasingGoal.goalTime}`
                  : ''}
              </p>
              <p>
                By {new Date(publicExtras.primaryChasingGoal.targetByDate).toLocaleDateString()}
                {publicExtras.primaryChasingGoal.raceName
                  ? ` · ${publicExtras.primaryChasingGoal.raceName}`
                  : ''}
              </p>
            </div>
          ) : (
            <p className="text-sm text-gray-600">
              No active plan or chasing goal yet.{' '}
              <Link href="/goals" className="font-semibold text-orange-600 hover:text-orange-700">
                Set a goal
              </Link>
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-gray-900 mb-2">Recovery &amp; sleep</h2>
          <p className="text-sm text-gray-600 mb-3">
            Body Battery, sleep stages, and resting heart rate from Garmin live on the Health page.
          </p>
          <Link
            href="/health"
            className="inline-flex text-sm font-semibold text-orange-600 hover:text-orange-700"
          >
            Open Health →
          </Link>
        </section>

        {/* Account (private) */}
        <section className="rounded-2xl border border-dashed border-gray-200 bg-gray-50/80 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">Account</h2>
          <p className="text-xs text-gray-500 mb-3">Private account details — not shown on your in-app profile or public GoFastWithMe page.</p>
          <dl className="text-sm divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
            {handle ? (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-gray-500">Handle</dt>
                <dd className="text-gray-900 font-medium">@{handle}</dd>
              </div>
            ) : null}
            {birthday ? (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-gray-500">Birthday</dt>
                <dd className="text-gray-900">
                  {new Date(birthday as string).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                  {age ? ` (${age})` : ''}
                </dd>
              </div>
            ) : null}
            {gender ? (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-gray-500">Gender</dt>
                <dd className="text-gray-900 capitalize">{gender}</dd>
              </div>
            ) : null}
            {phoneNumber ? (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-gray-500">Phone</dt>
                <dd className="text-gray-900">{phoneNumber}</dd>
              </div>
            ) : null}
            {email ? (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-gray-500">Email</dt>
                <dd className="text-gray-900 break-all">{email}</dd>
              </div>
            ) : null}
            {(city || state) && (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-gray-500">City, state</dt>
                <dd className="text-gray-900">{[city, state].filter(Boolean).join(', ')}</dd>
              </div>
            )}
          </dl>
        </section>

        <div className="flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            onClick={() => router.push('/profile/training')}
            className="text-orange-600 font-semibold hover:text-orange-700"
          >
            Training & pace →
          </button>
        </div>
      </div>
    </div>
  );
}
