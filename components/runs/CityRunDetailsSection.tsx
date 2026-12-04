'use client';

import { ArrowLeft, Calendar, Clock, MapPin, Repeat } from 'lucide-react';
import CityRunRouteMedia from '@/components/runs/CityRunRouteMedia';
import {
  formatRunDate,
  formatRunTime,
  type CityRunDetails,
  type RunClub,
  type RunSeries,
} from '@/components/runs/city-run-types';
import { buildClubPastCheckinCopy, resolveRunRsvpCopy, resolveRunPastCheckinCopy } from '@/lib/city-run-copy';
import { resolveSeriesOccurrenceFields } from '@/lib/city-run/resolve-series-occurrence-fields';
import { formatCityRunMetroBadge } from '@/lib/city-run/city-run-metro-badge';
import CityRunLinksHeader from '@/components/runs/CityRunLinksHeader';
import {
  mapImageUrlForRouteSection,
  resolveHostPhotoUrlFromRsvps,
  resolveRunHeroImage,
} from '@/lib/city-run/run-profile-visual';
import { isHostRsvpRole } from '@/lib/city-run/rsvp-role';
import ShakeoutRegistrationCallout from '@/components/races/ShakeoutRegistrationCallout';

type CityRunDetailsSectionProps = {
  run: CityRunDetails;
  showBackButton?: boolean;
  onBack?: () => void;
  showHostCard?: boolean;
  includeYear?: boolean;
  showRouteMedia?: boolean;
  compact?: boolean;
};

export default function CityRunDetailsSection({
  run,
  showBackButton = false,
  onBack,
  showHostCard = false,
  includeYear = true,
  showRouteMedia = true,
  compact = false,
}: CityRunDetailsSectionProps) {
  const timeLabel = formatRunTime(run.startTimeHour, run.startTimeMinute, run.startTimePeriod);
  const dateLabel = formatRunDate(run.runDay, includeYear);
  const metroBadge =
    run.metroBadge?.trim() ||
    formatCityRunMetroBadge({
      routeNeighborhood: run.routeNeighborhood,
      citySlug: run.citySlug,
      meetUpCity: run.meetUpCity,
      meetUpState: run.meetUpState,
    });

  const displayTitle =
    run.cityRunType === 'INDIVIDUAL'
      ? run.title
      : run.workout?.title?.trim() || run.title;

  const hostPhotoUrl =
    run.hostPhotoUrl ??
    resolveHostPhotoUrlFromRsvps(run.rsvps, isHostRsvpRole);

  const brandLogo =
    run.runBrandLogoUrl?.trim() || run.runBrand?.logoUrl?.trim() || null;
  const brandName = run.runBrandName?.trim() || run.runBrand?.name?.trim() || null;

  const visualInput = {
    profileEmoji: run.profileEmoji,
    coverPhotoUrl: run.coverPhotoUrl,
    mapImageUrl: run.mapImageUrl,
    runType: run.runType,
    runClub: run.runClub,
    runBrand: brandLogo ? { logoUrl: brandLogo, name: brandName } : null,
    hostPhotoUrl,
    route: run.route,
  };
  const heroImage = resolveRunHeroImage(visualInput);
  const showHeaderHero =
    Boolean(heroImage) &&
    !(showRouteMedia && heroImage?.source === "routeMap");
  const routeSectionMapUrl = mapImageUrlForRouteSection(
    visualInput,
    showHeaderHero ? heroImage : null,
  );

  return (
    <div className="space-y-4">
      {showBackButton && onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-gray-500 hover:text-gray-900 transition text-sm"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Runs
        </button>
      ) : null}

      {showHostCard && run.runClub ? (
        <div className="bg-white rounded-xl shadow-sm p-5 flex items-center gap-4">
          {run.runClub.logoUrl ? (
            <img
              src={run.runClub.logoUrl}
              alt={run.runClub.name}
              className="w-14 h-14 rounded-full object-cover border-2 border-gray-100"
            />
          ) : null}
          <div>
            <div className="text-xs text-gray-400 uppercase tracking-wide mb-0.5">Hosted by</div>
            <div className="font-bold text-gray-900">{run.runClub.name}</div>
            {run.runClub.city ? <div className="text-sm text-gray-500">{run.runClub.city}</div> : null}
          </div>
        </div>
      ) : null}

      {run.runStore || run.runBrand || run.runBrandName ? (
        <div className="bg-white rounded-xl shadow-sm p-5 flex items-center gap-4">
          {(run.runStore?.logoUrl ?? run.runBrandLogoUrl ?? run.runBrand?.logoUrl) ? (
            <img
              src={(run.runStore?.logoUrl ?? run.runBrandLogoUrl ?? run.runBrand?.logoUrl) as string}
              alt=""
              className="h-14 w-14 rounded-lg border border-gray-100 object-contain"
            />
          ) : null}
          <div>
            <div className="text-xs uppercase tracking-wide text-gray-400 mb-0.5">
              {run.runStore ? "Run store" : "Brand"}
            </div>
            <div className="font-bold text-gray-900">
              {run.runStore?.name ?? run.runBrandName ?? run.runBrand?.name}
            </div>
            {(() => {
              const brandWebsite =
                run.runBrandWebsiteUrl?.trim() ||
                run.runBrand?.websiteUrl?.trim() ||
                null;
              const website = run.runStore?.websiteUrl?.trim() || brandWebsite;
              if (!website) return null;
              const href = website.startsWith("http") ? website : `https://${website}`;
              return (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-sky-700 hover:underline"
                >
                  Visit website
                </a>
              );
            })()}
            {(() => {
              const handle =
                run.runBrandInstagramHandle?.trim()?.replace(/^@+/, "") ||
                run.runBrand?.instagramHandle?.trim()?.replace(/^@+/, "") ||
                null;
              if (!handle || run.runStore) return null;
              return (
                <a
                  href={`https://instagram.com/${handle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block text-sm text-sky-700 hover:underline"
                >
                  @{handle}
                </a>
              );
            })()}
          </div>
        </div>
      ) : null}

      <div className={`bg-white rounded-xl shadow-sm ${compact ? 'p-4' : 'p-6'}`}>
        {run.cityRunType === 'INDIVIDUAL' && run.clubAssociation && !run.runClub ? (
          <p className="mb-3 text-xs text-gray-500 text-center">
            Associated with {run.clubAssociation.nameSnapshot}
          </p>
        ) : null}

        <CityRunLinksHeader
          title={displayTitle}
          metroBadge={metroBadge}
          compact={compact}
          showHero={showHeaderHero}
          {...visualInput}
        />

        <ShakeoutRegistrationCallout
          registrationRequired={run.registrationRequired}
          registrationUrl={run.registrationUrl}
          className="mt-3"
        />

        <div className="space-y-2 sm:space-y-3 text-gray-700 mt-4 sm:mt-5">
          <div className="flex items-center gap-2 sm:gap-3">
            <Calendar className="h-4 w-4 text-gray-400 shrink-0" />
            <span>
              {run.dayOfWeek
                ? `Every ${run.dayOfWeek} · Next: ${formatRunDate(run.runDay, false)}`
                : dateLabel}
            </span>
          </div>
          {timeLabel ? (
            <div className="flex items-center gap-2 sm:gap-3">
              <Clock className="h-4 w-4 text-gray-400 shrink-0" />
              <span>{timeLabel}</span>
            </div>
          ) : null}
          <div className="flex items-start gap-2 sm:gap-3">
            <MapPin className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
            <div>
              <div className="font-medium">{run.meetUpPoint}</div>
              {run.meetUpNote ? (
                <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{run.meetUpNote}</p>
              ) : null}
              {(run.meetUpStreetAddress || run.meetUpCity) && (
                <div className="text-sm text-gray-500">
                  {[run.meetUpStreetAddress, run.meetUpCity, run.meetUpState].filter(Boolean).join(', ')}
                </div>
              )}
              {run.meetUpLat && run.meetUpLng ? (
                <a
                  href={`https://www.google.com/maps?q=${run.meetUpLat},${run.meetUpLng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-orange-500 hover:text-orange-600"
                >
                  Open in Maps →
                </a>
              ) : null}
            </div>
          </div>
          {(run.totalMiles || run.pace) && (
            <div className="flex gap-4 sm:gap-6 text-sm pt-1">
              {run.totalMiles ? (
                <span>
                  <span className="text-gray-400">Distance</span> {run.totalMiles} mi
                </span>
              ) : null}
              {run.pace ? (
                <span>
                  <span className="text-gray-400">Pace</span> {run.pace}
                </span>
              ) : null}
            </div>
          )}
        </div>

        {run.description?.trim() ? (
          <div className="mt-4 sm:mt-5 border-t border-gray-100 pt-4 sm:pt-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
              About this run
            </p>
            <p className="text-gray-700 text-sm whitespace-pre-wrap">{run.description.trim()}</p>
          </div>
        ) : null}
      </div>

      {showRouteMedia ? (
        <CityRunRouteMedia
          routePhotos={run.routePhotos}
          runPhotos={run.runPhotos}
          mapImageUrl={routeSectionMapUrl}
          stravaMapUrl={run.stravaMapUrl}
          workoutDescription={run.workoutDescription}
          directionsText={run.directionsText}
          route={run.route}
        />
      ) : null}
    </div>
  );
}

export function CityRunSeriesPanel({
  series,
  runClub,
  occurrenceMeetUpPoint,
  occurrenceStartTimeHour,
  occurrenceStartTimeMinute,
  occurrenceStartTimePeriod,
}: {
  series: RunSeries;
  runClub?: RunClub | null;
  /** This dated run — wins over series defaults for display. */
  occurrenceMeetUpPoint?: string | null;
  occurrenceStartTimeHour?: number | null;
  occurrenceStartTimeMinute?: number | null;
  occurrenceStartTimePeriod?: string | null;
}) {
  const resolved = resolveSeriesOccurrenceFields({
    occurrenceMeetUpPoint,
    seriesMeetUpPoint: series.meetUpPoint,
    occurrenceStartTimeHour,
    occurrenceStartTimeMinute,
    occurrenceStartTimePeriod,
    seriesStartTimeHour: series.startTimeHour,
    seriesStartTimeMinute: series.startTimeMinute,
    seriesStartTimePeriod: series.startTimePeriod,
  });

  const timeStr =
    resolved.startTimeHour != null
      ? `${resolved.startTimeHour}:${String(resolved.startTimeMinute ?? 0).padStart(2, '0')} ${resolved.startTimePeriod ?? 'AM'}`
      : null;

  const displayMeetUp = resolved.meetUpPoint;
  const locationDiffersFromSeries =
    resolved.meetUpPointSource === 'occurrence' &&
    Boolean(series.meetUpPoint?.trim()) &&
    displayMeetUp?.trim() !== series.meetUpPoint?.trim();

  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

  return (
    <div className="bg-white rounded-xl shadow-sm p-5 border border-orange-100">
      <div className="flex items-center gap-2 mb-4">
        <div className="p-1.5 bg-orange-50 rounded-lg">
          <Repeat className="h-4 w-4 text-orange-500" />
        </div>
        <div>
          <div className="text-xs text-gray-400 uppercase tracking-wide">Part of a series</div>
          <div className="font-semibold text-gray-900 text-sm">{series.name ?? 'Recurring Run'}</div>
        </div>
      </div>

      <div className="space-y-3 text-sm text-gray-600">
        <div className="flex items-center gap-2">
          <Calendar className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
          <span>Every {capitalize(series.dayOfWeek)}</span>
        </div>
        {timeStr ? (
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            <span>{timeStr}</span>
          </div>
        ) : null}
        {displayMeetUp ? (
          <div className="flex items-start gap-2">
            <MapPin className="h-3.5 w-3.5 text-gray-400 flex-shrink-0 mt-0.5" />
            <span>
              {displayMeetUp}
              {series.meetUpCity ? (
                <span className="text-gray-400">
                  {' '}
                  · {series.meetUpCity}
                  {series.meetUpState ? `, ${series.meetUpState}` : ''}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
      </div>

      {series.description ? (
        <p className="mt-4 pt-4 border-t border-gray-100 text-sm text-gray-500 leading-relaxed">
          {series.description}
        </p>
      ) : null}

      {runClub ? (
        <div className="mt-4 pt-4 border-t border-gray-100">
          <p className="text-xs text-gray-400 mb-2">Hosted by</p>
          <div className="flex items-center gap-2">
            {runClub.logoUrl ? (
              <img src={runClub.logoUrl} alt={runClub.name} className="w-7 h-7 rounded-full object-cover" />
            ) : null}
            <span className="text-sm font-medium text-gray-700">{runClub.name}</span>
          </div>
        </div>
      ) : null}

      <div className="mt-4 pt-4 border-t border-gray-100">
        <p className="text-xs text-gray-500">
          {locationDiffersFromSeries
            ? `Recurring every ${capitalize(series.dayOfWeek)} — this date meets at the location shown above.`
            : `This is a recurring run — same time, same place every ${capitalize(series.dayOfWeek)}.`}
        </p>
      </div>
    </div>
  );
}

export function CityRunRsvpPanel({
  runIsPast,
  rsvpLoading,
  onRsvp,
  onCheckin,
  runClub,
  cityRunType,
  runTitle,
  allowCheckin = true,
  publicRsvpPage = false,
  alreadyRsvped = false,
}: {
  runIsPast: boolean;
  rsvpLoading: boolean;
  onRsvp: (status: 'going' | 'not-going') => void;
  onCheckin: () => void;
  runClub?: { name: string } | null;
  cityRunType?: string | null;
  runTitle?: string | null;
  allowCheckin?: boolean;
  /** Join copy for visitors who are not on the run yet. */
  publicRsvpPage?: boolean;
  alreadyRsvped?: boolean;
}) {
  const socialCtx = { cityRunType, runClub, title: runTitle };
  const pastCopy = resolveRunPastCheckinCopy(socialCtx);
  const rsvpCopy = resolveRunRsvpCopy(socialCtx);

  if (alreadyRsvped && !runIsPast) {
    return null;
  }

  if (runIsPast && !publicRsvpPage) {
    if (!allowCheckin) return null;
    return (
      <div className="bg-white rounded-xl shadow-sm p-6">
        <p className="text-sm text-gray-500 mb-4">{pastCopy.prompt}</p>
        <button
          type="button"
          onClick={onCheckin}
          disabled={rsvpLoading}
          className="w-full py-3 bg-orange-500 text-white rounded-xl font-semibold hover:bg-orange-600 disabled:opacity-50 transition"
        >
          {rsvpLoading ? 'Loading…' : pastCopy.buttonLabel}
        </button>
      </div>
    );
  }

  const joinLabel = publicRsvpPage ? 'Join this Run' : rsvpCopy.goingLabel;
  const prompt = publicRsvpPage
    ? 'Add yourself to this run. Sign in if you need an account first.'
    : rsvpCopy.prompt;

  return (
    <div className="bg-white rounded-xl shadow-sm p-6">
      <p className="text-sm text-gray-500 mb-4">{prompt}</p>
      <button
        type="button"
        onClick={() => onRsvp('going')}
        disabled={rsvpLoading}
        className="w-full py-3 bg-orange-500 text-white rounded-xl font-semibold hover:bg-orange-600 disabled:opacity-50 transition"
      >
        {rsvpLoading ? 'Saving…' : joinLabel}
      </button>
    </div>
  );
}

export function CityRunGoingBanner({ rsvpRole }: { rsvpRole?: string | null }) {
  const hosting = rsvpRole === 'host';
  return (
    <div
      className={
        hosting
          ? 'bg-sky-50 border border-sky-200 rounded-xl px-4 py-3'
          : 'bg-green-50 border border-green-200 rounded-xl px-4 py-3'
      }
    >
      <span
        className={
          hosting
            ? 'text-sky-900 font-semibold text-sm'
            : 'text-green-800 font-semibold text-sm'
        }
      >
        {hosting ? "You're hosting" : "You're in"}
      </span>
    </div>
  );
}

export function CityRunCheckinCta({
  checkingIn,
  onCheckin,
  runClub,
}: {
  checkingIn: boolean;
  onCheckin: () => void;
  runClub?: { name: string } | null;
}) {
  const copy = buildClubPastCheckinCopy(runClub);
  return (
    <div className="bg-orange-50 border border-orange-200 rounded-xl px-4 py-4 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-orange-900 text-sm">{copy.ctaHeadline}</div>
        <div className="text-xs text-orange-700">{copy.ctaSubline}</div>
      </div>
      <button
        type="button"
        onClick={onCheckin}
        disabled={checkingIn}
        className="ml-auto px-4 py-2 bg-orange-500 text-white rounded-lg text-sm font-semibold hover:bg-orange-600 disabled:opacity-50 transition shrink-0"
      >
        {checkingIn ? 'Checking in…' : 'Check in →'}
      </button>
    </div>
  );
}
