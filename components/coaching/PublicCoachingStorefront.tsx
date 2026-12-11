'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { Calendar, MapPin, User } from 'lucide-react';
import type { CoachPublicPagePayload } from '@/lib/athlete-coach/athlete-coach-service';
import CoachingEngageCta from '@/components/coaching/CoachingEngageCta';

function displayName(athlete: CoachPublicPagePayload['athlete']): string {
  const n = [athlete.firstName, athlete.lastName].filter(Boolean).join(' ').trim();
  return n || 'Coach';
}

function companyTitle(data: CoachPublicPagePayload): string {
  return (
    data.company?.name?.trim() ||
    data.profile.companyName?.trim() ||
    displayName(data.athlete)
  );
}

function CoachCompactCard({ data, coachName }: { data: CoachPublicPagePayload; coachName: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      {data.athlete.photoURL ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.athlete.photoURL}
          alt=""
          className="w-12 h-12 rounded-full object-cover border border-slate-200"
        />
      ) : (
        <div className="w-12 h-12 rounded-full bg-slate-200 flex items-center justify-center">
          <User className="w-6 h-6 text-slate-500" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900">{coachName}</p>
        {data.profile.coachExperienceBio ? (
          <p className="text-sm text-slate-600 line-clamp-2 mt-0.5">
            {data.profile.coachExperienceBio}
          </p>
        ) : null}
        {data.runnerPageUrl ? (
          <Link
            href={data.runnerPageUrl}
            className="text-sm font-medium text-sky-700 hover:text-sky-900 mt-1 inline-block"
          >
            More about {coachName} on GoFast With Me →
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function PublicCoachingStorefrontInner({ data }: { data: CoachPublicPagePayload }) {
  const coachName = displayName(data.athlete);
  const businessName = companyTitle(data);
  const loc = [data.profile.city ?? data.athlete.city, data.profile.state ?? data.athlete.state]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-3xl mx-auto px-4 py-8 space-y-4">
          <div className="flex items-start gap-4">
            {data.company?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.company.logoUrl}
                alt=""
                className="w-16 h-16 rounded-xl object-cover border border-slate-200"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Coaching
              </p>
              <h1 className="text-3xl font-bold text-slate-900">{businessName}</h1>
              {data.profile.trainingFocus ? (
                <p className="mt-2 text-lg text-slate-700">{data.profile.trainingFocus}</p>
              ) : null}
              {loc ? (
                <p className="text-sm text-slate-500 flex items-center gap-1 mt-2">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  {loc}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 mb-2">
              Your coach
            </h2>
            <CoachCompactCard data={data} coachName={coachName} />
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10 space-y-8">
        {(data.registrations ?? []).length > 0 ? (
          <section className="space-y-4">
            <h2 className="text-2xl font-bold text-slate-900">Join a program</h2>
            <ul className="space-y-3">
              {(data.registrations ?? []).map((row) => {
                const price =
                  row.priceDisplay?.trim() ||
                  (row.priceCents != null
                    ? new Intl.NumberFormat('en-US', {
                        style: 'currency',
                        currency: 'USD',
                      }).format(row.priceCents / 100)
                    : null);
                const canPay = row.priceCents != null && row.priceCents > 0;
                return (
                  <li
                    key={row.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{row.name}</p>
                      {row.whatYouGet ? (
                        <p className="text-sm text-slate-600 mt-1">{row.whatYouGet}</p>
                      ) : null}
                      {price ? (
                        <p className="text-sm font-semibold text-slate-900 mt-2">{price}</p>
                      ) : null}
                    </div>
                    {canPay ? (
                      <Link
                        href={`/coach-checkout/${encodeURIComponent(row.id)}`}
                        className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 shrink-0"
                      >
                        Join &amp; pay
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {data.programs.length > 0 ? (
          <section className="space-y-6">
            <h2 className="text-2xl font-bold text-slate-900">Programs & offerings</h2>
            {data.programs.map((program) => (
              <article
                key={program.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
              >
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">{program.name}</h3>
                  {program.durationWeeks ? (
                    <p className="text-sm text-slate-500 mt-1">{program.durationWeeks} weeks</p>
                  ) : null}
                </div>
                {program.description ? (
                  <p className="text-slate-700 whitespace-pre-wrap">{program.description}</p>
                ) : null}
                {program.philosophy ? (
                  <p className="text-slate-600 text-sm whitespace-pre-wrap italic border-l-2 border-slate-200 pl-3">
                    {program.philosophy}
                  </p>
                ) : null}
                {program.offerings.length > 0 ? (
                  <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                    {program.offerings.map((o) => (
                      <li
                        key={o.id}
                        id={`offering-${o.id}`}
                        className="px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{o.name}</p>
                          {o.whatYouGet ? (
                            <p className="text-sm text-slate-600">{o.whatYouGet}</p>
                          ) : null}
                          {o.priceDisplay ? (
                            <p className="text-slate-900 font-semibold mt-1 sm:hidden">
                              {o.priceDisplay}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                          {o.priceDisplay ? (
                            <p className="text-slate-900 font-semibold hidden sm:block">
                              {o.priceDisplay}
                            </p>
                          ) : null}
                          <CoachingEngageCta
                            coachHandle={data.handle}
                            offeringId={o.id}
                            offeringName={o.name}
                            discoveryCallUrl={data.profile.discoveryCallUrl}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </section>
        ) : null}

        {data.profile.discoveryCallUrl ? (
          <section className="rounded-2xl bg-sky-600 text-white p-8 text-center space-y-4">
            <Calendar className="w-10 h-10 mx-auto opacity-90" />
            <h2 className="text-2xl font-bold">Book a discovery call</h2>
            <CoachingEngageCta
              coachHandle={data.handle}
              discoveryCallUrl={data.profile.discoveryCallUrl}
            />
          </section>
        ) : null}
      </main>
    </div>
  );
}

export default function PublicCoachingStorefront({ data }: { data: CoachPublicPagePayload }) {
  return (
    <Suspense fallback={null}>
      <PublicCoachingStorefrontInner data={data} />
    </Suspense>
  );
}