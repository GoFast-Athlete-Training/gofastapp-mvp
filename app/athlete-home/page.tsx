'use client';

import type { LucideIcon } from 'lucide-react';
import {
  Calendar,
  Footprints,
  MapPin,
  MessageCircle,
  Mountain,
  Timer,
  Trophy,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { auth } from '@/lib/firebase';
import { LocalStorageAPI } from '@/lib/localstorage';
import TopNav from '@/components/shared/TopNav';
import AthleteSidebar from '@/components/athlete/AthleteSidebar';
import LogRaceResultSheet from '@/components/races/LogRaceResultSheet';
import RaceCompleteModal, {
  isRaceCongratsDismissed,
} from '@/components/athlete/RaceCompleteModal';
import { PaceContextCard } from '@/components/athlete/PaceContextCard';
import { WeekMileageBar } from '@/components/training/WeekMileageBar';
import { SignupRaceDayBeforeBanner } from '@/components/races/RaceDayBanner';
import { RaceDayGoalBanner } from '@/components/races/RaceDayGoalBanner';
import { RacePrepForkActions } from '@/components/races/RacePrepForkActions';
import RunClubLeaderHomeCard from '@/components/runclub/leader/RunClubLeaderHomeCard';
import type { RaceCompleteAnalysis } from '@/components/athlete/RaceCompleteModal';
import Image from 'next/image';
import api from '@/lib/api';
import { formatCalendarDate } from '@/lib/calendar-date';
import Link from 'next/link';
import {
  formatPaceTargetRangeForDisplay,
  formatPaceTargetSingleForDisplay,
  normalizePaceTargetEncodingVersion,
  RACE_DISTANCES_MILES,
} from '@/lib/workout-generator/pace-calculator';
import { metersToMiDisplay } from '@/lib/training/workout-preview-payload';
import {
  deriveSessionStatus,
  sessionStatusBadgeClass,
  sessionStatusLabel,
} from '@/lib/training/session-status';
import { isWeeklyRecapSummary } from '@/lib/training/weekly-pace-service';
import {
  fetchTrainingPlanDetail,
  fetchPlanWeekSchedule,
  type PlanDayCard,
} from '@/lib/training/fetch-plan-week-client';
import type { WeekPerformanceSnapshot } from '@/lib/training/week-performance-types';
import {
  currentTrainingWeekNumber,
  effectiveTrainingWeekCount,
  formatPlanDateDisplay,
  localTodayKey,
  ymdFromDate,
} from '@/lib/training/plan-utils';
import {
  getRacePhaseLocal,
  raceCalendarDaysFromTodayLocal,
} from '@/lib/race-calendar-phase';
import {
  myRacePlannerHref,
  signupClaimRaceDateIso,
  signupDisplayName,
  signupDisplaySlug,
  signupRegistryId,
} from '@/lib/races/athlete-race-signup-display';
import { formatPlannedWorkoutTitle } from '@/lib/training/workout-display-title';
import { normalizeDistanceForPace } from '@/lib/pace-utils';
import { goalRaceFromGoal } from '@/lib/goal-race-display';
import {
  buildLongEffortEvidenceFromRun,
  computeRaceReadiness,
  parseGoalTimeToSeconds,
  parsePaceStringToSecPerMile,
} from '@/lib/training/race-projection';
import { resolveGoalRacePace } from '@/lib/training/goal-pace-calculator';

function homeSessionPaceLabel(
  segments:
    | {
        stepOrder: number;
        targets: unknown;
        paceTargetEncodingVersion?: number;
      }[]
    | undefined
): string | null {
  if (!segments?.length) return null;
  const sorted = [...segments].sort((a, b) => a.stepOrder - b.stepOrder);
  for (const seg of sorted) {
    const arr = seg.targets as
      | { type?: string; valueLow?: number; valueHigh?: number; value?: number }[]
      | null;
    if (!Array.isArray(arr) || !arr[0]) continue;
    const t = arr[0];
    if (String(t.type || '').toUpperCase() !== 'PACE') continue;
    const low = t.valueLow ?? t.value;
    const high = t.valueHigh;
    const enc = normalizePaceTargetEncodingVersion(seg.paceTargetEncodingVersion);
    if (low != null && typeof low === 'number' && high != null && typeof high === 'number') {
      return formatPaceTargetRangeForDisplay(low, high, enc);
    }
    if (low != null && typeof low === 'number') {
      return formatPaceTargetSingleForDisplay(low, enc);
    }
  }
  return null;
}

function formatSecPerMile(sec: number | null | undefined): string {
  if (sec == null || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}/mi`;
}

function formatDurationMin(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const m = Math.round(sec / 60);
  return m > 0 ? `${m} min` : null;
}

/** distance in meters, duration in seconds */
function paceSecPerMileFromActivity(
  distanceM: number | null,
  durationSec: number | null
): number | null {
  if (distanceM == null || durationSec == null) return null;
  if (distanceM <= 0 || durationSec <= 0) return null;
  const miles = distanceM / 1609.34;
  if (miles <= 0) return null;
  return durationSec / miles;
}

function homeLastRunDayLabel(activityStartTime: string | null, date: string | null): string {
  const raw = activityStartTime ?? date;
  if (!raw) return '';
  try {
    return new Date(raw).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

/** Title-case distance labels (marathon → Marathon, half marathon → Half Marathon). */
function normalizeGoalDistanceLabel(raw: unknown): string {
  if (raw == null) return '';
  const s = String(raw).trim();
  if (!s) return '';
  return s
    .split(/\s+/)
    .map((word) =>
      word
        .split('-')
        .map((part) =>
          part.length ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part
        )
        .join('-')
    )
    .join(' ');
}

type ActivePlanSummary = {
  planId?: string | null;
  name: string;
  hasSchedule: boolean;
};
type GoingRunRow = {
  id: string;
  title: string;
  date: string;
  city: string;
  runClub?: { name: string; logoUrl?: string | null; city?: string | null } | null;
};

/** From GET /api/race-signups — athlete self-declared races + registry snapshot */
type RaceSignupWithRegistry = {
  id: string;
  raceRegistryId: string;
  name?: string;
  raceDate?: string;
  slug?: string | null;
  distanceLabel?: string | null;
  city?: string | null;
  state?: string | null;
  goalTime?: string | null;
  race_registry: {
    id: string;
    slug: string | null;
    name: string;
    distanceLabel: string | null;
    distanceMeters: number | null;
    raceDate?: string;
    city: string | null;
    state: string | null;
    country: string | null;
    registrationUrl: string | null;
    startTime: string | null;
  };
};

function signupDaysUntil(s: RaceSignupWithRegistry): number | null {
  return raceCalendarDaysFromTodayLocal(signupClaimRaceDateIso(s));
}

function planDayMilesHome(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters) || meters <= 0) return '—';
  const mi = meters / 1609.34;
  if (mi >= 10) return `${Math.round(mi)} mi`;
  return `${mi.toFixed(1)} mi`;
}

function workoutTypeMeta(workoutType: string): { Icon: LucideIcon; label: string } {
  switch (workoutType) {
    case 'Easy':
      return { Icon: Wind, label: 'Easy run' };
    case 'Tempo':
      return { Icon: Zap, label: 'Tempo' };
    case 'Intervals':
      return { Icon: Timer, label: 'Intervals' };
    case 'LongRun':
      return { Icon: Mountain, label: 'Long run' };
    case 'Race':
      return { Icon: Trophy, label: 'Race day' };
    default:
      return { Icon: Footprints, label: 'Workout' };
  }
}

type LastSyncedActivityStrip = {
  id: string;
  activityName: string | null;
  activityType: string | null;
  startTime: string | null;
  distance: number | null;
  duration: number | null;
  linkedWorkoutId: string | null;
};

function pickPrimaryGoal(
  goals: { status?: string; targetByDate?: string }[]
): (typeof goals)[0] | null {
  if (!Array.isArray(goals) || goals.length === 0) return null;
  const active = goals.filter((g) => g.status === 'ACTIVE');
  if (active.length > 0) return active[0] ?? null;
  const comp = goals
    .filter((g) => g.status === 'COMPLETED')
    .sort(
      (a, b) =>
        new Date(b.targetByDate as string).getTime() - new Date(a.targetByDate as string).getTime()
    );
  return comp[0] ?? null;
}

function raceDateToIsoString(rd: string | Date | null | undefined): string | null {
  if (rd == null) return null;
  if (typeof rd === 'string') return rd;
  try {
    return new Date(rd).toISOString();
  } catch {
    return null;
  }
}

export default function AthleteHomePage() {
  const router = useRouter();
  const [athlete, setAthlete] = useState<any>(null);
  const [upcomingSessions, setUpcomingSessions] = useState<any[]>([]);
  const [garminConnected, setGarminConnected] = useState(false);
  const [connectingGarmin, setConnectingGarmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [primaryGoal, setPrimaryGoal] = useState<any>(null);
  const [paceNotifications, setPaceNotifications] = useState<
    {
      id: string;
      adjustmentSecPerMile: number;
      summaryMessage: string | null;
    }[]
  >([]);
  const [activePlanSummary, setActivePlanSummary] = useState<ActivePlanSummary | null>(null);
  const [myGoingRuns, setMyGoingRuns] = useState<GoingRunRow[]>([]);
  const [lastSyncedActivity, setLastSyncedActivity] = useState<LastSyncedActivityStrip | null>(null);
  const [weekPlanProgress, setWeekPlanProgress] = useState<WeekPerformanceSnapshot | null>(null);
  const [todayPlanDay, setTodayPlanDay] = useState<PlanDayCard | null>(null);
  const [raceSignups, setRaceSignups] = useState<RaceSignupWithRegistry[]>([]);
  const [primaryRaceResult, setPrimaryRaceResult] = useState<{
    id: string;
    officialFinishTime: string | null;
    source: string;
    prAchieved?: boolean;
    goalAchieved?: boolean;
    analysis: RaceCompleteAnalysis | null;
  } | null>(null);
  const [primaryRaceResultHydrated, setPrimaryRaceResultHydrated] = useState(false);
  const [logResultOpen, setLogResultOpen] = useState(false);
  const [raceCompleteModalOpen, setRaceCompleteModalOpen] = useState(false);
  const loadHome = useCallback(async () => {
    const athleteId = LocalStorageAPI.getAthleteId();
    if (!athleteId) {
      router.replace('/welcome');
      return;
    }

    setLoading(true);

    let row: any = null;
    try {
      const profileRes = await api.get(`/athlete/${athleteId}`);
      row = profileRes.data?.athlete;
      if (!row) {
        router.replace('/welcome');
        return;
      }
      setAthlete(row);
    } catch (profileErr: any) {
      const status = profileErr?.response?.status;
      if (status === 404 || status === 401) {
        router.replace('/welcome');
        return;
      }
      if (status === 403) {
        LocalStorageAPI.setAthleteId('');
        localStorage.removeItem('athleteId');
        router.replace('/welcome');
        return;
      }
      console.error('athlete-home: profile fetch failed', profileErr);
      setLoading(false);
      return;
    }

    const [goalsRes, upcomingRes, paceRes, goingRes, lastActivityRes, raceSignupsRes] =
      await Promise.allSettled([
        api.get('/goals?status=ALL'),
        api.get('/training/upcoming'),
        api.get(`/athlete/${athleteId}/pace-notifications`),
        api.get('/me/my-going-runs'),
        api.get('/me/last-activity'),
        api.get('/race-signups'),
      ]);

    let pickedPrimary: any = null;
    if (goalsRes.status === 'fulfilled') {
      const goals = goalsRes.value.data?.goals ?? [];
      pickedPrimary = pickPrimaryGoal(goals);
      setPrimaryGoal(pickedPrimary);
    } else {
      console.warn('athlete-home: goals fetch failed', goalsRes.reason);
      setPrimaryGoal(null);
    }

    if (pickedPrimary?.id) {
      try {
        const rr = await api.get('/race-results', { params: { goalId: pickedPrimary.id } });
        const r = rr.data?.result as
          | {
              id: string;
              officialFinishTime?: string | null;
              source?: string;
              prAchieved?: boolean;
              goalAchieved?: boolean;
            }
          | null
          | undefined;
        const an = rr.data?.analysis as RaceCompleteAnalysis | null | undefined;
        if (r && typeof r.id === 'string') {
          setPrimaryRaceResult({
            id: r.id,
            officialFinishTime: typeof r.officialFinishTime === 'string' ? r.officialFinishTime : null,
            source: typeof r.source === 'string' ? r.source : 'manual',
            prAchieved: r.prAchieved,
            goalAchieved: r.goalAchieved,
            analysis: an ?? null,
          });
        } else {
          setPrimaryRaceResult(null);
        }
      } catch {
        setPrimaryRaceResult(null);
      }
    } else {
      setPrimaryRaceResult(null);
    }

    if (upcomingRes.status === 'fulfilled') {
      const d = upcomingRes.value.data as {
        sessions?: unknown[];
        activePlanSummary?: ActivePlanSummary | null;
      };
      setUpcomingSessions(Array.isArray(d.sessions) ? d.sessions : []);
      setActivePlanSummary(
        d.activePlanSummary && typeof d.activePlanSummary.name === 'string'
          ? {
              name: d.activePlanSummary.name,
              hasSchedule: Boolean(d.activePlanSummary.hasSchedule),
              planId:
                typeof d.activePlanSummary.planId === 'string'
                  ? d.activePlanSummary.planId
                  : null,
            }
          : null
      );
    } else {
      console.warn('athlete-home: upcoming training fetch failed', upcomingRes.reason);
      setUpcomingSessions([]);
      setActivePlanSummary(null);
    }

    if (goingRes.status === 'fulfilled') {
      const runs = goingRes.value.data?.runs;
      setMyGoingRuns(Array.isArray(runs) ? runs : []);
    } else {
      setMyGoingRuns([]);
    }

    if (paceRes.status === 'fulfilled') {
      setPaceNotifications(paceRes.value.data?.notifications ?? []);
    } else {
      setPaceNotifications([]);
    }

    if (raceSignupsRes.status === 'fulfilled') {
      const list = raceSignupsRes.value.data?.signups;
      setRaceSignups(Array.isArray(list) ? (list as RaceSignupWithRegistry[]) : []);
    } else {
      console.warn('athlete-home: race signups fetch failed', raceSignupsRes.reason);
      setRaceSignups([]);
    }

    if (lastActivityRes.status === 'fulfilled') {
      const act = lastActivityRes.value.data?.activity as LastSyncedActivityStrip | null | undefined;
      if (act?.id) {
        setLastSyncedActivity({
          id: act.id,
          activityName: act.activityName ?? null,
          activityType: act.activityType ?? null,
          startTime: act.startTime ?? null,
          distance: act.distance ?? null,
          duration: act.duration ?? null,
          linkedWorkoutId:
            typeof act.linkedWorkoutId === 'string' ? act.linkedWorkoutId : null,
        });
      } else {
        setLastSyncedActivity(null);
      }
    } else {
      setLastSyncedActivity(null);
    }

    let todayPlan: PlanDayCard | null = null;
    setWeekPlanProgress(null);
    const upcomingData =
      upcomingRes.status === 'fulfilled'
        ? (upcomingRes.value.data as {
            activePlanSummary?: ActivePlanSummary | null;
          })
        : null;
    const hasSchedule = Boolean(upcomingData?.activePlanSummary?.hasSchedule);
    if (hasSchedule) {
      try {
        const listRes = await api.get('/training-plan?status=active');
        const plans = listRes.data?.plans as { id: string }[] | undefined;
        const planId = Array.isArray(plans) && plans[0]?.id ? plans[0].id : null;
        const u = auth.currentUser;
        if (planId && u) {
          const token = await u.getIdToken();
          const { plan: raw } = await fetchTrainingPlanDetail(planId, token);
          const p = raw as {
            startDate: string;
            totalWeeks: number;
            race_registry?: { raceDate?: string } | null;
          };
          const eff = effectiveTrainingWeekCount(
            new Date(p.startDate),
            p.totalWeeks,
            p.race_registry?.raceDate ? new Date(p.race_registry.raceDate) : null
          );
          const wn = currentTrainingWeekNumber(p.startDate, eff);
          const { days, weekPerformance } = await fetchPlanWeekSchedule(planId, wn, token);
          setWeekPlanProgress(weekPerformance ?? null);
          const todayKey = localTodayKey();
          todayPlan = days.find((d) => d.dateKey === todayKey) ?? null;
        }
      } catch (e) {
        console.warn('athlete-home: today plan day fetch failed', e);
        setWeekPlanProgress(null);
      }
    }
    setTodayPlanDay(todayPlan);

    const garminFromStorage =
      typeof window !== 'undefined' && localStorage.getItem('garminConnected') === 'true';
    setGarminConnected(!!row.garmin_connected || garminFromStorage);

    setLoading(false);
  }, [router]);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  const refreshPrimaryRaceResult = useCallback(() => {
    if (!primaryGoal?.id) {
      setPrimaryRaceResult(null);
      setPrimaryRaceResultHydrated(true);
      return;
    }
    setPrimaryRaceResultHydrated(false);
    void api
      .get('/race-results', { params: { goalId: primaryGoal.id } })
      .then((r) => {
        const res = r.data?.result as
          | {
              id: string;
              officialFinishTime?: string | null;
              source?: string;
              prAchieved?: boolean;
              goalAchieved?: boolean;
            }
          | null
          | undefined;
        const an = r.data?.analysis as RaceCompleteAnalysis | null | undefined;
        if (res && typeof res.id === 'string') {
          setPrimaryRaceResult({
            id: res.id,
            officialFinishTime:
              typeof res.officialFinishTime === 'string' ? res.officialFinishTime : null,
            source: typeof res.source === 'string' ? res.source : 'manual',
            prAchieved: res.prAchieved,
            goalAchieved: res.goalAchieved,
            analysis: an ?? null,
          });
        } else {
          setPrimaryRaceResult(null);
        }
      })
      .catch(() => setPrimaryRaceResult(null))
      .finally(() => setPrimaryRaceResultHydrated(true));
  }, [primaryGoal]);

  useEffect(() => {
    void refreshPrimaryRaceResult();
  }, [refreshPrimaryRaceResult]);

  const goalIsCompleteForModal =
    primaryGoal != null &&
    (primaryGoal.status === 'COMPLETED' ||
      (primaryGoal.targetByDate != null &&
        new Date(primaryGoal.targetByDate).getTime() < Date.now() - 24 * 60 * 60 * 1000));

  useEffect(() => {
    if (loading) return;
    if (!primaryRaceResultHydrated) return;
    if (!primaryGoal?.id) {
      setRaceCompleteModalOpen(false);
      return;
    }
    if (!goalIsCompleteForModal) {
      setRaceCompleteModalOpen(false);
      return;
    }
    if (primaryRaceResult?.officialFinishTime) {
      setRaceCompleteModalOpen(false);
      return;
    }
    if (isRaceCongratsDismissed(primaryGoal.id)) {
      setRaceCompleteModalOpen(false);
      return;
    }
    setRaceCompleteModalOpen(true);
  }, [
    loading,
    primaryRaceResultHydrated,
    primaryGoal?.id,
    goalIsCompleteForModal,
    primaryRaceResult?.officialFinishTime,
  ]);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((user) => {
      if (!user) {
        router.replace('/signup');
      }
    });
    return () => unsub();
  }, [router]);

  const handleConnectGarmin = async () => {
    const athleteId = LocalStorageAPI.getAthleteId();
    if (!athleteId) {
      alert('Please sign in to connect Garmin');
      return;
    }

    setConnectingGarmin(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        alert('Please sign in to connect Garmin');
        setConnectingGarmin(false);
        return;
      }
      const firebaseToken = await currentUser.getIdToken();

      const response = await fetch(`/api/auth/garmin/authorize?athleteId=${athleteId}&popup=true`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${firebaseToken}` },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error((errorData as { error?: string }).error || 'Failed to get auth URL');
      }

      const data = await response.json();
      if (!data.authUrl) {
        throw new Error(data.error || 'Invalid response from server');
      }

      const popup = window.open(data.authUrl, 'garmin-oauth', 'width=600,height=700,scrollbars=yes,resizable=yes');

      if (!popup) {
        alert('Popup blocked. Please allow popups for this site.');
        setConnectingGarmin(false);
        return;
      }

      const checkPopup = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkPopup);
          setConnectingGarmin(false);
          void loadHome();
        }
      }, 500);

      const messageHandler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;

        if (event.data.type === 'GARMIN_OAUTH_SUCCESS') {
          clearInterval(checkPopup);
          if (!popup.closed) popup.close();
          setConnectingGarmin(false);
          setGarminConnected(true);
          localStorage.setItem('garminConnected', 'true');
          void loadHome();
          window.removeEventListener('message', messageHandler);
        } else if (event.data.type === 'GARMIN_OAUTH_ERROR') {
          clearInterval(checkPopup);
          if (!popup.closed) popup.close();
          setConnectingGarmin(false);
          alert('Failed to connect Garmin: ' + (event.data.error || 'Unknown error'));
          window.removeEventListener('message', messageHandler);
        }
      };
      window.addEventListener('message', messageHandler);
    } catch (error: any) {
      console.error('Error connecting Garmin:', error);
      alert('Failed to connect Garmin: ' + (error.message || 'Unknown error'));
      setConnectingGarmin(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  if (!athlete) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600 mb-4">Please sign in to continue</p>
          <button
            onClick={() => router.replace('/signup')}
            className="bg-orange-500 text-white px-6 py-2 rounded-lg hover:bg-orange-600"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const goalRace = goalRaceFromGoal(primaryGoal);

  const primaryRaceRegistryId = goalRace?.id ?? null;
  const primarySignupIdForGoalRace =
    primaryRaceRegistryId != null
      ? raceSignups.find((s) => s.race_registry.id === primaryRaceRegistryId)?.id ?? null
      : null;
  const primaryRaceYmdForSheet =
    goalRace?.raceDate != null
      ? ymdFromDate(new Date(goalRace.raceDate))
      : primaryGoal?.targetByDate != null
        ? ymdFromDate(new Date(primaryGoal.targetByDate))
        : '';

  const goalRaceIsoStr = raceDateToIsoString(goalRace?.raceDate);
  const goalDaysUntilSidebar = raceCalendarDaysFromTodayLocal(goalRaceIsoStr);
  const goalDaysLeft =
    goalDaysUntilSidebar != null ? Math.max(0, goalDaysUntilSidebar) : null;
  const goalPhase = getRacePhaseLocal(goalRaceIsoStr);
  const goalIsPastRace = goalPhase === 'post_early' || goalPhase === 'post_cooled';
  const showPostRaceHomePhase = goalIsPastRace || goalIsCompleteForModal;
  const goalDaysUntil = raceCalendarDaysFromTodayLocal(goalRaceIsoStr);

  const nextTrainingIncomplete =
    upcomingSessions.find(
      (s: { garminDetailActivityId?: string | null; isPlanSession?: boolean }) =>
        !s.garminDetailActivityId && s.isPlanSession
    ) ??
    upcomingSessions.find(
      (s: { garminDetailActivityId?: string | null }) => !s.garminDetailActivityId
    ) ??
    null;
  const nextTraining =
    nextTrainingIncomplete ??
    upcomingSessions.find((s: { isPlanSession?: boolean }) => s.isPlanSession) ??
    upcomingSessions[0] ??
    null;
  const nextTrainingComplete = Boolean(nextTraining?.garminDetailActivityId);
  const nextTrainingHref =
    nextTraining?.workoutId && String(nextTraining.workoutId).length > 0
      ? nextTrainingComplete
        ? `/workouts/${nextTraining.workoutId}?back=/training`
        : `/workouts/${nextTraining.workoutId}`
      : '/training';
  const nextTrainingDay =
    nextTraining?.date != null
      ? new Date(nextTraining.date).toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        })
      : null;
  const nextTrainingPace = nextTraining ? homeSessionPaceLabel(nextTraining.segments) : null;

  const nextGoingRun = myGoingRuns[0] ?? null;
  const nextGoingDay =
    nextGoingRun?.date != null
      ? formatCalendarDate(nextGoingRun.date, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        })
      : null;

  const raceName = goalRace?.name ?? null;
  const raceDateStr =
    primaryGoal?.targetByDate != null
      ? new Date(primaryGoal.targetByDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

  const primaryGoalAthleteRaceId =
    typeof primaryGoal?.athleteRaceId === 'string'
      ? primaryGoal.athleteRaceId
      : typeof primaryGoal?.id === 'string'
        ? primaryGoal.id
        : null;

  const goalTrainingSetupHref = primaryGoalAthleteRaceId
    ? `/training-setup?athleteRaceId=${encodeURIComponent(primaryGoalAthleteRaceId)}`
    : '/training-setup';

  const showTrainingAtGlance =
    !goalIsPastRace &&
    !goalIsCompleteForModal &&
    Boolean(activePlanSummary?.hasSchedule);

  const nextUpcomingSignupForPlan =
    raceSignups
      .filter((s) => {
        const d = signupDaysUntil(s);
        if (d == null || d <= 0) return false;
        if (primaryGoalAthleteRaceId && s.id === primaryGoalAthleteRaceId) return false;
        return true;
      })
      .sort((a, b) => (signupDaysUntil(a) ?? 99) - (signupDaysUntil(b) ?? 99))[0] ?? null;

  const activePlanIdForPostRace =
    activePlanSummary?.planId?.trim() || null;

  const goalDistanceNorm = normalizeGoalDistanceLabel(primaryGoal?.distance);

  const raceDaySignupForHome = raceSignups.find((s) => signupDaysUntil(s) === 0);
  const upcomingRaceSignupForHome = !raceDaySignupForHome
    ? raceSignups
        .filter((s) => {
          const d = signupDaysUntil(s);
          return d != null && d >= 1 && d <= 7;
        })
        .sort((a, b) => (signupDaysUntil(a) ?? 99) - (signupDaysUntil(b) ?? 99))[0]
    : undefined;
  const daysUntilUpcomingRace =
    upcomingRaceSignupForHome != null ? signupDaysUntil(upcomingRaceSignupForHome) : null;

  const signupPostEarlyNoGoal =
    primaryGoal == null
      ? raceSignups
          .filter(
            (s) => getRacePhaseLocal(signupClaimRaceDateIso(s)) === 'post_early'
          )
          .sort((a, b) => {
            const ad = signupClaimRaceDateIso(a);
            const bd = signupClaimRaceDateIso(b);
            return new Date(bd ?? 0).getTime() - new Date(ad ?? 0).getTime();
          })[0]
      : undefined;

  const showGoalDayBeforeBanner =
    Boolean(primaryGoal) &&
    goalDaysUntil === 1 &&
    primaryRaceRegistryId != null &&
    goalRace != null;

  const showGoalRaceWeekBanner =
    Boolean(primaryGoal) &&
    goalPhase === 'pre' &&
    goalDaysUntil != null &&
    goalDaysUntil >= 2 &&
    goalDaysUntil <= 7 &&
    primaryRaceRegistryId != null &&
    goalRace != null;

  const showSignupDayBeforeBanner =
    !raceDaySignupForHome &&
    !showGoalDayBeforeBanner &&
    upcomingRaceSignupForHome != null &&
    daysUntilUpcomingRace === 1;

  const cardFindRun =
    'block rounded-xl border-2 border-sky-200 bg-sky-50/70 p-5 shadow-sm hover:border-sky-300 hover:shadow-md transition-all h-full';
  const cardTraining =
    'block rounded-xl border-2 border-emerald-200 bg-emerald-50/80 p-5 shadow-sm hover:border-emerald-300 hover:shadow-md transition-all h-full';
  const showStartPlanCard =
    !goalIsCompleteForModal && !primaryGoal && !showTrainingAtGlance;
  const findRunColSpanLg =
    showTrainingAtGlance || showStartPlanCard ? 'lg:col-span-2' : 'lg:col-span-5';

  const lastActivityDayLabel = lastSyncedActivity
    ? homeLastRunDayLabel(lastSyncedActivity.startTime, null)
    : '';
  const lastActivityPaceSec =
    lastSyncedActivity != null
      ? paceSecPerMileFromActivity(lastSyncedActivity.distance, lastSyncedActivity.duration)
      : null;
  const lastActivityDurationMin =
    lastSyncedActivity != null ? formatDurationMin(lastSyncedActivity.duration) : null;

  const fiveKPaceStr =
    typeof athlete?.fiveKPace === 'string' && athlete.fiveKPace.trim()
      ? athlete.fiveKPace.trim()
      : null;

  const distanceKeyForProjection =
    primaryGoal != null
      ? normalizeDistanceForPace(
          String(primaryGoal.distance ?? ''),
          goalRace?.distanceMeters != null
            ? Number(goalRace.distanceMeters)
            : null
        )
      : null;

  const eventMilesForProjection =
    distanceKeyForProjection && RACE_DISTANCES_MILES[distanceKeyForProjection] != null
      ? RACE_DISTANCES_MILES[distanceKeyForProjection]
      : goalRace?.distanceMeters != null &&
          Number.isFinite(Number(goalRace.distanceMeters))
        ? Number(goalRace.distanceMeters) / 1609.344
        : null;

  const longEffortEvidence =
    lastSyncedActivity?.distance != null &&
    lastSyncedActivity.duration != null &&
    lastSyncedActivity.distance > 0 &&
    lastSyncedActivity.duration > 0
      ? buildLongEffortEvidenceFromRun({
          activityId: lastSyncedActivity.id,
          activityName: lastSyncedActivity.activityName,
          startTime: lastSyncedActivity.startTime,
          distanceMiles: lastSyncedActivity.distance / 1609.344,
          durationSeconds: lastSyncedActivity.duration,
        })
      : null;

  const current5kSecPerMile = fiveKPaceStr ? parsePaceStringToSecPerMile(fiveKPaceStr) : null;

  const resolvedGoalRacePace =
    primaryGoal != null
      ? resolveGoalRacePace({
          goalTime: primaryGoal.goalTime,
          dbGoalRacePaceSecPerMile:
            typeof primaryGoal.goalRacePace === 'number' ? primaryGoal.goalRacePace : null,
          distanceMeters: goalRace?.distanceMeters ?? null,
          distanceLabel: goalRace?.distanceLabel ?? null,
          goalDistance: primaryGoal.distance ?? null,
        })
      : null;

  const raceReadiness =
    eventMilesForProjection != null && eventMilesForProjection > 0
      ? computeRaceReadiness({
          current5kSecPerMile,
          goalFinishSec: primaryGoal?.goalTime?.trim()
            ? parseGoalTimeToSeconds(primaryGoal.goalTime.trim())
            : null,
          goalPaceSecPerMile: resolvedGoalRacePace?.goalPaceSecPerMile ?? null,
          goalPace5KSecPerMile:
            typeof primaryGoal?.goalPace5K === 'number' ? primaryGoal.goalPace5K : null,
          eventMiles: eventMilesForProjection,
          evidence: longEffortEvidence,
        })
      : null;

  const raceLogoUrl =
    typeof goalRace?.logoUrl === 'string' && goalRace.logoUrl.trim()
      ? goalRace.logoUrl.trim()
      : null;
  const raceCity = goalRace?.city ?? null;
  const raceState = goalRace?.state ?? null;
  const raceCityState =
    [raceCity, raceState].filter((x) => x && String(x).trim()).join(', ') || null;

  // Slug-based link to the personal race page for goal management
  const goalRaceSlug =
    typeof goalRace?.slug === 'string' && goalRace.slug.trim()
      ? goalRace.slug.trim()
      : null;
  const goalRaceHref = goalRaceSlug ? `/myrace/${goalRaceSlug}` : '/races';
  const goalRacePlanHref =
    primaryRaceRegistryId != null
      ? myRacePlannerHref(goalRaceSlug, primaryRaceRegistryId)
      : goalRaceHref;

  // Primary upcoming signup (soonest future race) used when there's no goal yet
  const primaryUpcomingSignup = !primaryGoal
    ? raceSignups
        .filter((s) => {
          const d = signupDaysUntil(s);
          return d != null && d > 0;
        })
        .sort((a, b) => (signupDaysUntil(a) ?? 99) - (signupDaysUntil(b) ?? 99))[0] ?? null
    : null;

  let todayRunIcon = Footprints;
  let todayTypeLabel = 'Workout';
  let todayStoredTitleSubtitle: string | null = null;
  const todayPlanComplete = Boolean(todayPlanDay?.garminDetailActivityId);
  const todayPlanHref =
    todayPlanComplete && todayPlanDay?.workoutId
      ? `/workouts/${todayPlanDay.workoutId}?back=/training`
      : todayPlanDay?.dateKey
        ? `/training/day/${todayPlanDay.dateKey}?source=home`
        : '/training';
  if (todayPlanDay) {
    const tm = workoutTypeMeta(todayPlanDay.workoutType);
    todayRunIcon = tm.Icon;
    todayTypeLabel = tm.label;
    const rawT = todayPlanDay.title.trim();
    const plannedTitle = formatPlannedWorkoutTitle(
      todayPlanDay.workoutType,
      todayPlanDay.estimatedDistanceInMeters,
      { dayAssigned: todayPlanDay.dayAssigned }
    );
    if (rawT && rawT !== plannedTitle) {
      todayStoredTitleSubtitle = rawT;
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopNav />
      <div className="flex flex-1 overflow-hidden min-w-0">
        <AthleteSidebar />

        <main className="flex-1 overflow-y-auto min-w-0 pb-24 lg:pb-0">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <div className="mb-6">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 mb-1">
                Welcome back, {athlete.firstName}!
              </h1>
              <p className="text-gray-600 text-sm">Here&apos;s your training at a glance</p>
            </div>

            {athlete.leaderContext?.clubs?.length || LocalStorageAPI.getClubManagerActivationToken() ? (
              <RunClubLeaderHomeCard leaderContext={athlete.leaderContext} />
            ) : null}

            {primaryGoal &&
            goalPhase === 'race_day' &&
            primaryRaceRegistryId &&
            goalRace ? (
              <RaceDayGoalBanner
                raceName={goalRace.name}
                distanceLabel={goalRace.distanceLabel}
                plannerHref={goalRacePlanHref}
                raceHubHref={`/race-hub/${primaryRaceRegistryId}`}
                cheerName={
                  typeof athlete?.firstName === 'string' ? athlete.firstName : null
                }
                locationLabel={
                  [goalRace.city, goalRace.state]
                    .filter((x) => x && String(x).trim())
                    .join(', ') || null
                }
              />
            ) : !primaryGoal && raceDaySignupForHome ? (
              <RaceDayGoalBanner
                raceName={signupDisplayName(raceDaySignupForHome)}
                distanceLabel={
                  raceDaySignupForHome.distanceLabel ??
                  raceDaySignupForHome.race_registry.distanceLabel
                }
                plannerHref={myRacePlannerHref(
                  signupDisplaySlug(raceDaySignupForHome),
                  raceDaySignupForHome.race_registry.id
                )}
                raceHubHref={`/race-hub/${raceDaySignupForHome.race_registry.id}`}
                cheerName={
                  typeof athlete?.firstName === 'string' ? athlete.firstName : null
                }
                locationLabel={
                  [
                    raceDaySignupForHome.race_registry.city,
                    raceDaySignupForHome.race_registry.state,
                  ]
                    .filter((x) => x && String(x).trim())
                    .join(', ') || null
                }
                startTimeLabel={raceDaySignupForHome.race_registry.startTime}
              />
            ) : showGoalDayBeforeBanner && goalRace && primaryRaceRegistryId ? (
              <SignupRaceDayBeforeBanner
                raceRegistryId={primaryRaceRegistryId}
                raceName={goalRace.name}
                distanceLabel={goalRace.distanceLabel}
                slug={goalRace.slug}
              />
            ) : primaryGoal &&
              goalPhase === 'post_early' &&
              primaryRaceRegistryId &&
              goalRace ? (
              <div className="mb-4 rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-5 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex gap-3 min-w-0">
                    <Trophy className="h-10 w-10 shrink-0 text-emerald-600" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
                        You just raced
                      </p>
                      <h2 className="mt-2 text-xl font-bold text-gray-900">
                        {goalRace.name}
                      </h2>
                      {goalRace.distanceLabel ? (
                        <p className="text-sm text-emerald-900/90">
                          {goalRace.distanceLabel}
                        </p>
                      ) : null}
                      <p className="mt-2 text-sm text-gray-700">
                        Close out your build — we&apos;ll pull your finish from Activity when it&apos;s matched,
                        then save a reflection and move this plan to history.
                      </p>
                    </div>
                  </div>
                      <div className="flex shrink-0 flex-col gap-2 self-start sm:items-end">
                  <Link
                    href="/training"
                    className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Close out this plan
                  </Link>
                  {nextUpcomingSignupForPlan ? (
                    <Link
                      href={
                        nextUpcomingSignupForPlan.goalTime?.trim()
                          ? `/training-setup?athleteRaceId=${encodeURIComponent(nextUpcomingSignupForPlan.id)}`
                          : nextUpcomingSignupForPlan.race_registry.slug
                            ? `/myrace/${nextUpcomingSignupForPlan.race_registry.slug}`
                            : '/races'
                      }
                      className="inline-flex items-center justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                    >
                      Train for {signupDisplayName(nextUpcomingSignupForPlan)}
                    </Link>
                  ) : (
                    <Link
                      href="/races"
                      className="inline-flex items-center justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                    >
                      Find your next race
                    </Link>
                  )}
                  {activePlanIdForPostRace ? (
                    <Link
                      href={`/training-setup/${activePlanIdForPostRace}`}
                      className="text-sm font-medium text-gray-700 underline underline-offset-2 hover:text-gray-900"
                    >
                      Analyze your plan
                    </Link>
                  ) : null}
                </div>
                </div>
              </div>
            ) : primaryGoal &&
              goalPhase === 'post_cooled' &&
              primaryRaceRegistryId &&
              goalRace ? (
              <div className="mb-4 rounded-2xl border-2 border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Race complete
                </p>
                <h2 className="text-xl font-bold text-gray-900">{goalRace.name}</h2>
                {goalRace.distanceLabel ? (
                  <p className="text-sm text-gray-600">{goalRace.distanceLabel}</p>
                ) : null}
                <p className="mt-2 text-sm text-gray-700">
                  Your training history is saved. Ready to find the next one?
                </p>
                <div className="mt-4 flex flex-wrap gap-3 items-center">
                  {nextUpcomingSignupForPlan ? (
                    <Link
                      href={
                        nextUpcomingSignupForPlan.goalTime?.trim()
                          ? `/training-setup?athleteRaceId=${encodeURIComponent(nextUpcomingSignupForPlan.id)}`
                          : nextUpcomingSignupForPlan.race_registry.slug
                            ? `/myrace/${nextUpcomingSignupForPlan.race_registry.slug}`
                            : '/races'
                      }
                      className="inline-flex justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                    >
                      Train for {signupDisplayName(nextUpcomingSignupForPlan)}
                    </Link>
                  ) : (
                    <Link
                      href="/races"
                      className="inline-flex justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                    >
                      Find your next race
                    </Link>
                  )}
                  {activePlanIdForPostRace ? (
                    <Link
                      href={`/training-setup/${activePlanIdForPostRace}`}
                      className="inline-flex justify-center rounded-lg text-sm font-medium text-gray-700 underline underline-offset-2 hover:text-gray-900"
                    >
                      Analyze your plan
                    </Link>
                  ) : null}
                  {primaryRaceResult?.officialFinishTime ? (
                    <button
                      type="button"
                      onClick={() => setLogResultOpen(true)}
                      className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      Update your result
                    </button>
                  ) : (
                    <>
                      <Link
                        href="/activities?view=all"
                        className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
                      >
                        Find your activity
                      </Link>
                      <button
                        type="button"
                        onClick={() => setLogResultOpen(true)}
                        className="text-sm font-medium text-gray-700 hover:text-gray-900"
                      >
                        Log time manually
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : !primaryGoal && signupPostEarlyNoGoal ? (
              <div className="mb-4 rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-5 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex gap-3 min-w-0">
                    <Trophy className="h-10 w-10 shrink-0 text-emerald-600" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
                        You just raced
                      </p>
                      <h2 className="mt-2 text-xl font-bold text-gray-900">
                        {signupPostEarlyNoGoal.race_registry.name}
                      </h2>
                      {signupPostEarlyNoGoal.race_registry.distanceLabel ? (
                        <p className="text-sm text-emerald-900/90">
                          {signupPostEarlyNoGoal.race_registry.distanceLabel}
                        </p>
                      ) : null}
                      <p className="mt-2 text-sm text-gray-700">
                        Find your race-day activity in Activity, then close out your plan on Training.
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/activities?view=all"
                    className="inline-flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 self-start"
                  >
                    Find your activity
                  </Link>
                </div>
              </div>
            ) : showGoalRaceWeekBanner &&
              goalRace &&
              primaryRaceRegistryId &&
              goalDaysUntil != null ? (
              <div className="mb-4 rounded-2xl border-2 border-violet-200 bg-gradient-to-br from-violet-50 to-fuchsia-50 p-5 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">
                      Race in {goalDaysUntil} day{goalDaysUntil === 1 ? '' : 's'}
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-gray-900">
                      {goalRace.name}
                    </h2>
                    {goalRace.distanceLabel ? (
                      <p className="text-sm text-gray-600">
                        {goalRace.distanceLabel}
                      </p>
                    ) : null}
                    <p className="mt-2 text-sm text-gray-700">
                      You&apos;ve put in the work. Race week is here.
                    </p>
                  </div>
                  <RacePrepForkActions
                    plannerHref={goalRacePlanHref}
                    raceHubHref={`/race-hub/${primaryRaceRegistryId}`}
                    seeMyPlanHref="/training"
                    variant="heroLight"
                    layout="row"
                  />
                </div>
              </div>
            ) : showSignupDayBeforeBanner && upcomingRaceSignupForHome ? (
              <SignupRaceDayBeforeBanner
                raceRegistryId={
                  signupRegistryId(upcomingRaceSignupForHome) ??
                  upcomingRaceSignupForHome.race_registry.id
                }
                raceName={signupDisplayName(upcomingRaceSignupForHome)}
                distanceLabel={
                  upcomingRaceSignupForHome.distanceLabel ??
                  upcomingRaceSignupForHome.race_registry.distanceLabel
                }
                slug={signupDisplaySlug(upcomingRaceSignupForHome)}
              />
            ) : null}


            {/* Row 1: Today + Race goal */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
              <div className="lg:col-span-3">
                {todayPlanDay ? (
                  <div
                    className={`rounded-2xl border-2 p-5 shadow-sm h-full flex flex-col ${
                      todayPlanComplete
                        ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-white'
                        : 'border-orange-300 bg-gradient-to-br from-orange-50 to-amber-50'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold uppercase tracking-wide ${
                        todayPlanComplete ? 'text-emerald-800' : 'text-orange-900'
                      }`}
                    >
                      {todayPlanComplete ? 'Your run' : "Today's run"}
                    </p>
                    <div className="mt-3 flex items-start gap-3">
                      {(() => {
                        const Icon = todayRunIcon;
                        return (
                          <Icon
                            className={`h-9 w-9 shrink-0 ${
                              todayPlanComplete ? 'text-emerald-600' : 'text-orange-600'
                            }`}
                            aria-hidden
                          />
                        );
                      })()}
                      <div className="min-w-0 flex-1">
                        <p className="text-2xl font-bold text-gray-900 leading-tight">{todayTypeLabel}</p>
                        {todayPlanComplete ? (
                          <p className="text-lg font-semibold text-emerald-800 mt-1">
                            Workout complete
                          </p>
                        ) : (
                          <p className="text-lg font-semibold text-gray-800 tabular-nums mt-1">
                            {planDayMilesHome(todayPlanDay.estimatedDistanceInMeters)} total
                          </p>
                        )}
                        {todayStoredTitleSubtitle && !todayPlanComplete ? (
                          <p className="text-xs text-gray-600 mt-2 italic leading-snug">
                            {todayStoredTitleSubtitle}
                            <span className="not-italic text-gray-500 block mt-1">
                              Plan details (intervals, structure) — total volume above.
                            </span>
                          </p>
                        ) : null}
                        <p className="text-sm text-gray-600 mt-2">
                          {formatPlanDateDisplay(todayPlanDay.dateKey || String(todayPlanDay.date), {
                            weekday: 'long',
                            month: 'short',
                            day: 'numeric',
                          })}
                          {todayPlanDay.garminDetailActivityId ? (
                            <span className="ml-2 font-semibold text-emerald-700">· Complete</span>
                          ) : (
                            (() => {
                              const st = deriveSessionStatus({
                                dateKey: todayPlanDay.dateKey,
                                garminDetailActivityId: todayPlanDay.garminDetailActivityId,
                                skippedAt: todayPlanDay.skippedAt,
                                workoutType: todayPlanDay.workoutType,
                                title: todayPlanDay.title,
                              });
                              if (st === 'rest') return null;
                              return (
                                <span
                                  className={`ml-2 font-semibold rounded-full px-2 py-0.5 text-xs ${sessionStatusBadgeClass(st)}`}
                                >
                                  · {sessionStatusLabel(st)}
                                </span>
                              );
                            })()
                          )}
                        </p>
                        <Link
                          href={todayPlanHref}
                          className={`mt-4 inline-flex justify-center rounded-xl px-5 py-2.5 text-sm font-semibold text-white w-full sm:w-auto ${
                            todayPlanComplete
                              ? 'bg-emerald-600 hover:bg-emerald-700'
                              : 'bg-orange-600 hover:bg-orange-700'
                          }`}
                        >
                          {todayPlanComplete ? 'Review run' : "View today's workout"}
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : primaryGoal && showPostRaceHomePhase ? (
                  <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm h-full flex flex-col">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                      {goalPhase === 'post_cooled' ? 'Race complete' : 'You just raced'}
                    </p>
                    <h2 className="mt-2 text-2xl font-bold text-gray-900 leading-tight">
                      {raceName || 'Your race'}
                    </h2>
                    {goalDistanceNorm ? (
                      <p className="text-sm text-gray-600 mt-1">{goalDistanceNorm}</p>
                    ) : null}
                    <p className="text-sm text-gray-700 mt-2 flex-1">
                      {primaryRaceResult?.officialFinishTime
                        ? 'Your finish is saved. Pick what you want to train for next.'
                        : 'Match your race-day activity in Activity, then choose your next goal when you are ready.'}
                    </p>
                    {nextUpcomingSignupForPlan ? (
                      <Link
                        href={
                          nextUpcomingSignupForPlan.goalTime?.trim()
                            ? `/training-setup?athleteRaceId=${encodeURIComponent(nextUpcomingSignupForPlan.id)}`
                            : nextUpcomingSignupForPlan.race_registry.slug
                              ? `/myrace/${nextUpcomingSignupForPlan.race_registry.slug}`
                              : '/races'
                        }
                        className="mt-4 inline-flex justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 w-full sm:w-auto"
                      >
                        Train for {signupDisplayName(nextUpcomingSignupForPlan)}
                      </Link>
                    ) : (
                      <Link
                        href="/races"
                        className="mt-4 inline-flex justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 w-full sm:w-auto"
                      >
                        Find your next race →
                      </Link>
                    )}
                    {!primaryRaceResult?.officialFinishTime ? (
                      <Link
                        href="/activities?view=all"
                        className="mt-3 inline-flex justify-center rounded-xl border-2 border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 w-full sm:w-auto"
                      >
                        Find your activity
                      </Link>
                    ) : null}
                    {activePlanIdForPostRace ? (
                      <Link
                        href={`/training-setup/${activePlanIdForPostRace}`}
                        className="mt-3 text-sm font-semibold text-emerald-900 hover:text-emerald-950"
                      >
                        Analyze your plan →
                      </Link>
                    ) : null}
                  </div>
                ) : activePlanSummary?.hasSchedule ? (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-white p-5 shadow-sm h-full flex flex-col justify-center">
                    <p className="text-sm font-medium text-gray-800">No session on your schedule today</p>
                    <p className="text-gray-600 text-sm mt-1">Log a run or check your week in Training Hub.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href="/activities"
                        className="text-sm font-semibold text-orange-600 hover:text-orange-700"
                      >
                        Activity →
                      </Link>
                      <Link href="/training" className="text-sm font-semibold text-gray-700 hover:text-gray-900">
                        Training Hub →
                      </Link>
                    </div>
                  </div>
                ) : primaryGoal ? (
                  <div className="rounded-2xl border-2 border-orange-300 bg-gradient-to-br from-orange-50 to-amber-50 p-5 shadow-sm h-full flex flex-col">
                    <p className="text-xs font-semibold uppercase tracking-wide text-orange-900">
                      Build your plan
                    </p>
                    <h2 className="mt-2 text-2xl font-bold text-gray-900 leading-tight">
                      {raceName || 'Your race'}
                    </h2>
                    {goalDistanceNorm ? (
                      <p className="text-sm text-gray-600 mt-1">{goalDistanceNorm}</p>
                    ) : null}
                    {goalDaysLeft != null ? (
                      <p className="text-sm text-gray-700 mt-2">
                        {goalDaysLeft === 0
                          ? 'Race day — build your schedule to stay on track.'
                          : `${goalDaysLeft} day${goalDaysLeft === 1 ? '' : 's'} until race day.`}
                      </p>
                    ) : (
                      <p className="text-sm text-gray-700 mt-2">
                        Turn your goal into a week-by-week schedule.
                      </p>
                    )}
                    <p className="text-sm text-gray-600 mt-3 flex-1">
                      Today&apos;s workout will show up here once your plan is built.
                    </p>
                    <Link
                      href={goalTrainingSetupHref}
                      className="mt-4 inline-flex justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 w-full sm:w-auto"
                    >
                      Build training plan →
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm h-full">
                    <p className="text-sm text-gray-700">Start a plan to see today&apos;s sessions here.</p>
                    <Link
                      href="/training-setup"
                      className="mt-3 inline-block text-sm font-semibold text-orange-600 hover:text-orange-700"
                    >
                      Start or connect a plan →
                    </Link>
                  </div>
                )}
              </div>

              <div className="lg:col-span-2">
                {primaryGoal && goalIsCompleteForModal ? (
                  <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm h-full flex flex-col">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Race in the books</p>
                    <div className="mt-2 flex gap-3 items-start">
                      <Trophy className="h-10 w-10 shrink-0 text-amber-500" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-bold text-gray-900 leading-snug">
                          {raceName || 'Your race'}
                        </h2>
                        {goalDistanceNorm ? (
                          <p className="text-xs text-gray-500 mt-0.5">{goalDistanceNorm}</p>
                        ) : null}
                        {raceCityState ? (
                          <p className="text-sm text-gray-600 mt-1 flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
                            {raceCityState}
                          </p>
                        ) : null}
                        {primaryRaceResult?.officialFinishTime ? (
                          <>
                            {primaryRaceResult.analysis ? (
                              <>
                                <p className="text-base font-bold text-gray-900 mt-2">
                                  {primaryRaceResult.analysis.headline}
                                </p>
                                <p className="text-sm text-gray-700 mt-1 leading-relaxed">
                                  {primaryRaceResult.analysis.subText}
                                </p>
                              </>
                            ) : (
                              <p className="text-sm text-gray-700 mt-3 leading-relaxed">
                                When you&apos;re ready, set your next goal so training and the home view
                                stay in sync.
                              </p>
                            )}
                            <p className="text-sm text-emerald-900 font-medium mt-2 tabular-nums">
                              Finish: {primaryRaceResult.officialFinishTime}
                              {primaryRaceResult.source === 'garmin' ? ' · from Garmin' : ''}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-gray-700 mt-3 leading-relaxed">
                            Nice work. Find your race-day activity to match to this race on Activity, or
                            set your next goal when you&apos;re ready.
                          </p>
                        )}
                      </div>
                    </div>
                    {primaryRaceRegistryId && primaryRaceYmdForSheet ? (
                      primaryRaceResult?.officialFinishTime ? (
                        <button
                          type="button"
                          onClick={() => setLogResultOpen(true)}
                          className="mt-3 inline-flex justify-center rounded-xl border-2 border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 w-full"
                        >
                          Update your result
                        </button>
                      ) : (
                        <>
                          <Link
                            href="/activities?view=all"
                            className="mt-3 inline-flex justify-center rounded-xl border-2 border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 w-full"
                          >
                            Find your activity
                          </Link>
                          <button
                            type="button"
                            onClick={() => setLogResultOpen(true)}
                            className="mt-2 inline-flex justify-center rounded-xl px-4 py-2 text-sm font-semibold text-emerald-900 hover:text-emerald-950 w-full"
                          >
                            Log time manually
                          </button>
                        </>
                      )
                    ) : null}
                    <Link
                      href="/races"
                      className="mt-3 inline-flex justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 w-full"
                    >
                      Find your next race →
                    </Link>
                  </div>
                ) : primaryGoal ? (
                  <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm h-full flex flex-col">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Race goal</p>
                    <div className="mt-2 flex gap-3 items-start">
                      {raceLogoUrl ? (
                        <img
                          src={raceLogoUrl}
                          alt=""
                          className="h-10 w-10 rounded-lg object-contain shrink-0 border border-gray-100 bg-white"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-bold text-gray-900 leading-snug">
                          {raceName || 'Your goal'}
                        </h2>
                        {goalDistanceNorm ? (
                          <p className="text-xs text-gray-500 mt-0.5">{goalDistanceNorm}</p>
                        ) : null}
                        {raceCityState ? (
                          <p className="text-sm text-gray-600 mt-1 flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
                            {raceCityState}
                          </p>
                        ) : null}
                        <p className="text-sm text-gray-600 mt-1 flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
                          {raceDateStr ?? '—'}
                          {goalDaysLeft != null ? (
                            <span className="text-gray-500">
                              ·{' '}
                              {goalDaysLeft === 0
                                ? 'Race day'
                                : `${goalDaysLeft} day${goalDaysLeft === 1 ? '' : 's'} to go`}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm border-t border-gray-100 pt-3">
                      <div>
                        <dt className="text-gray-500 text-xs">Goal time</dt>
                        <dd className="font-semibold text-gray-900 tabular-nums">
                          {primaryGoal.goalTime?.trim() ? primaryGoal.goalTime : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-gray-500 text-xs">Goal pace</dt>
                        <dd className="font-semibold text-gray-900 tabular-nums">
                          {resolvedGoalRacePace?.goalPaceSecPerMile != null
                            ? formatSecPerMile(resolvedGoalRacePace.goalPaceSecPerMile)
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-gray-500 text-xs">Current 5K pace</dt>
                        <dd className="font-semibold text-gray-900 tabular-nums">
                          {current5kSecPerMile != null ? (
                            formatSecPerMile(current5kSecPerMile)
                          ) : (
                            <Link
                              href="/profile/training"
                              className="text-orange-700 hover:underline"
                            >
                              Set 5K pace
                            </Link>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-gray-500 text-xs">
                          {raceReadiness?.confidence && raceReadiness.confidence !== 'none'
                            ? 'Estimated finish'
                            : 'Race estimate'}
                        </dt>
                        <dd className="font-semibold text-gray-900 tabular-nums leading-tight">
                          {raceReadiness?.estimatedFinish ? (
                            <>
                              {raceReadiness.estimatedFinish}
                              {raceReadiness.estimatedPace ? (
                                <span className="block text-xs font-normal text-gray-600">
                                  {raceReadiness.estimatedPace} avg
                                </span>
                              ) : null}
                            </>
                          ) : raceReadiness?.readinessLabel ? (
                            <span className="text-sm font-medium text-gray-700 leading-snug">
                              {raceReadiness.readinessLabel}
                            </span>
                          ) : (
                            '—'
                          )}
                        </dd>
                      </div>
                    </dl>
                    {raceReadiness?.gapLabel &&
                    raceReadiness.gapLabel !== raceReadiness.readinessLabel ? (
                      <p className="mt-2 text-sm text-gray-700 border-t border-gray-100 pt-2">
                        {raceReadiness.gapLabel}
                      </p>
                    ) : null}
                    {raceReadiness?.modelFinishFrom5k &&
                    raceReadiness.confidence === 'none' &&
                    raceReadiness.requiresEnduranceEvidence ? (
                      <p className="mt-1 text-xs text-gray-500">
                        5K-only model would suggest ~{raceReadiness.modelFinishFrom5k} — not used
                        without a recent long run.
                      </p>
                    ) : null}
                    <div className="mt-3">
                      <Link
                        href={goalRaceHref}
                        className="text-sm font-semibold text-orange-600 hover:text-orange-700"
                      >
                        Open race page →
                      </Link>
                    </div>
                  </div>
                ) : primaryUpcomingSignup ? (
                  <div className="rounded-2xl border border-dashed border-orange-200 bg-orange-50/60 p-4 h-full flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-orange-700 mb-1">
                        No goal set
                      </p>
                      <p className="text-base font-bold text-gray-900 leading-snug">
                        {primaryUpcomingSignup.race_registry.name}
                      </p>
                      {primaryUpcomingSignup.race_registry.distanceLabel ? (
                        <p className="text-xs text-gray-500 mt-0.5">
                          {primaryUpcomingSignup.race_registry.distanceLabel}
                        </p>
                      ) : null}
                      <p className="text-xs text-gray-500 mt-1">
                        {(() => {
                          const iso = signupClaimRaceDateIso(primaryUpcomingSignup);
                          return iso
                            ? new Date(iso).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })
                            : '—';
                        })()}
                      </p>
                    </div>
                    <Link
                      href={
                        primaryUpcomingSignup.race_registry.slug
                          ? `/myrace/${primaryUpcomingSignup.race_registry.slug}`
                          : '/races'
                      }
                      className="mt-3 inline-flex justify-center rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 w-full"
                    >
                      Set your goal →
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50/80 p-4 h-full flex flex-col justify-center">
                    <p className="text-sm text-gray-700">Add a race to set your goal and anchor your plan.</p>
                    <Link
                      href="/races/find"
                      className="mt-2 inline-flex justify-center rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 w-full"
                    >
                      Find a race →
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {/* Row 2: Training + Find a run (training hidden entirely after a completed goal) */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
              {showTrainingAtGlance ? (
                <div className={`${cardTraining} lg:col-span-3 cursor-default hover:border-emerald-200`}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800 mb-1">
                    Training Hub
                  </p>
                  {activePlanSummary?.name ? (
                    <h2 className="text-lg font-semibold text-gray-900 leading-snug">
                      {activePlanSummary.name}
                    </h2>
                  ) : (
                    <h2 className="text-lg font-semibold text-gray-900 leading-snug">Your training</h2>
                  )}
                  <div className="mt-3 pt-3 border-t border-emerald-200/80">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900 mb-2">
                      {nextTrainingComplete ? 'Latest completed' : 'Next session'}
                    </p>
                    {nextTraining ? (
                      <>
                        <p className="text-base font-semibold text-gray-900 leading-snug">
                          {nextTraining.title}
                        </p>
                        <p className="text-sm text-gray-600 mt-1">
                          {nextTrainingDay ?? 'Date TBD'}
                          {nextTraining.workoutType ? (
                            <>
                              {' '}
                              ·{' '}
                              <span className="capitalize">
                                {String(nextTraining.workoutType).toLowerCase()}
                              </span>
                            </>
                          ) : null}
                          {nextTrainingComplete ? (
                            <span className="ml-1 font-semibold text-emerald-700">· Complete</span>
                          ) : null}
                        </p>
                        {!nextTrainingComplete && nextTrainingPace ? (
                          <p className="text-sm text-gray-700 mt-2">
                            Target <span className="font-medium">{nextTrainingPace}</span>
                          </p>
                        ) : null}
                        {nextTrainingComplete ? (
                          <p className="text-sm text-gray-700 mt-2">
                            Workout complete — review your pace, distance, and coach feedback.
                          </p>
                        ) : null}
                        <Link
                          href={nextTrainingHref}
                          className="text-sm font-semibold text-emerald-800 mt-2 inline-block hover:underline"
                        >
                          {nextTrainingComplete ? 'Review run →' : 'Open workout →'}
                        </Link>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-gray-700">Nothing scheduled ahead in your plan.</p>
                        <Link
                          href="/training"
                          className="text-sm font-semibold text-emerald-800 mt-2 inline-block hover:underline"
                        >
                          Training Hub →
                        </Link>
                      </>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-emerald-900">
                    <Link href="/training" className="hover:underline">
                      Training Hub
                    </Link>
                    <Link href="/profile#goal" className="hover:underline">
                      Goal
                    </Link>
                    <Link href="/activities" className="hover:underline">
                      Activity
                    </Link>
                    <Link href="/performance" className="hover:underline">
                      Performance
                    </Link>
                  </div>
                </div>
              ) : showStartPlanCard ? (
                <div
                  className={`${cardTraining} lg:col-span-3 cursor-default hover:border-emerald-200 hover:shadow-sm`}
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800 mb-1">
                    Training Hub
                  </p>
                  <h2 className="text-lg font-semibold text-gray-900">Start your plan</h2>
                  <p className="text-sm text-gray-700 mt-2">
                    Connect a schedule from your goal or build workouts week by week.
                  </p>
                  <Link
                    href="/training-setup"
                    className="text-sm font-semibold text-emerald-800 mt-4 inline-block hover:underline"
                  >
                    Start or connect a plan →
                  </Link>
                </div>
              ) : null}

              {nextGoingRun ? (
                <div className={`${cardFindRun} ${findRunColSpanLg}`}>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-sky-800 mb-2">
                    Find a run with others
                  </h2>
                  <p className="text-xs font-medium text-sky-900/80 mb-1">You&apos;re going</p>
                  <p className="text-base font-semibold text-gray-900 leading-snug">{nextGoingRun.title}</p>
                  <p className="text-sm text-gray-600 mt-1">
                    {nextGoingDay ?? 'Date TBD'}
                    {nextGoingRun.city ? ` · ${nextGoingRun.city}` : ''}
                  </p>
                  <Link
                    href={`/gorun/${nextGoingRun.id}`}
                    className="text-sm font-semibold text-sky-800 mt-3 inline-block hover:underline"
                  >
                    Open meetup →
                  </Link>
                  <p className="text-xs text-sky-900/70 mt-3 pt-3 border-t border-sky-200/80">
                    <Link href="/gorun" className="font-medium hover:underline">
                      Go run with others →
                    </Link>
                  </p>
                </div>
              ) : (
                <Link href="/gorun" className={`${cardFindRun} ${findRunColSpanLg}`}>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-sky-800 mb-2">
                    Go run with others
                  </h2>
                  <p className="text-gray-800 text-sm leading-relaxed">
                    Host a run with a map meetup, build a workout, or join a RunCrew.
                  </p>
                  <span className="text-sm font-semibold text-sky-800 mt-3 inline-block">
                    Open Run hub →
                  </span>
                </Link>
              )}
            </div>

            {weekPlanProgress &&
            weekPlanProgress.sessionsPlanned > 0 &&
            activePlanSummary?.hasSchedule &&
            !goalIsPastRace ? (
              <div className="mb-6 rounded-xl border border-orange-100 bg-orange-50/60 px-4 py-3 text-sm text-gray-800">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  This week
                </p>
                <p className="font-semibold text-gray-900 tabular-nums">
                  {weekPlanProgress.sessionsCompleted} of {weekPlanProgress.sessionsPlanned}{' '}
                  sessions complete
                  {weekPlanProgress.sessionsMissed > 0
                    ? ` · ${weekPlanProgress.sessionsMissed} missed`
                    : ''}
                  {weekPlanProgress.sessionsSkipped > 0
                    ? ` · ${weekPlanProgress.sessionsSkipped} skipped`
                    : ''}
                </p>
                {weekPlanProgress.plannedMetersTotal > 0 ? (
                  <div className="mt-3">
                    <WeekMileageBar
                      variant="progress"
                      actualMiles={weekPlanProgress.actualMetersMatched / 1609.34}
                      plannedMiles={weekPlanProgress.plannedMetersTotal / 1609.34}
                    />
                  </div>
                ) : null}
                {weekPlanProgress.longRunCompletionRatio != null ? (
                  <p className="mt-1 text-gray-700">
                    Long run:{' '}
                    {weekPlanProgress.longRunCompleted
                      ? `complete (${Math.round(weekPlanProgress.longRunCompletionRatio * 100)}% of planned)`
                      : 'not complete yet'}
                  </p>
                ) : null}
                <Link
                  href="/training"
                  className="mt-2 inline-block text-sm font-semibold text-orange-700 hover:text-orange-800"
                >
                  Open Training Hub →
                </Link>
                <Link
                  href="/performance"
                  className="mt-1 ml-0 sm:ml-3 inline-block text-sm font-semibold text-orange-700 hover:text-orange-800"
                >
                  Full performance →
                </Link>
              </div>
            ) : null}

            {lastSyncedActivity ? (
              <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Latest run
                    </p>
                    <Link
                      href="/activities"
                      className="text-xs font-semibold text-orange-600 hover:text-orange-700"
                    >
                      See all →
                    </Link>
                  </div>
                  <p className="text-sm text-gray-900 mt-1 leading-snug">
                    <span className="font-semibold">
                      {lastSyncedActivity.activityName || 'Run'}
                    </span>
                    {lastSyncedActivity.activityType ? (
                      <span className="text-gray-600"> · {lastSyncedActivity.activityType}</span>
                    ) : null}
                    {lastActivityDayLabel ? (
                      <>
                        {' '}
                        · {lastActivityDayLabel}
                      </>
                    ) : null}
                    {lastSyncedActivity.distance != null && lastSyncedActivity.distance > 0 ? (
                      <>
                        {' '}
                        · {metersToMiDisplay(lastSyncedActivity.distance)}
                      </>
                    ) : null}
                    {lastActivityPaceSec != null && Number.isFinite(lastActivityPaceSec) ? (
                      <>
                        {' '}
                        · {formatSecPerMile(Math.round(lastActivityPaceSec))}
                      </>
                    ) : null}
                    {lastActivityDurationMin ? (
                      <>
                        {' '}
                        · {lastActivityDurationMin}
                      </>
                    ) : null}
                  </p>
                  {!lastSyncedActivity.linkedWorkoutId ? (
                    <p className="text-xs text-gray-600 mt-2">
                      Not linked to a plan workout yet — it should link automatically after Garmin
                      sync. Open the activity only if you need to match it manually.
                    </p>
                  ) : null}
                </div>
                <Link
                  href={
                    lastSyncedActivity.linkedWorkoutId
                      ? `/workouts/${lastSyncedActivity.linkedWorkoutId}?back=/training`
                      : `/activities/${lastSyncedActivity.id}`
                  }
                  className="shrink-0 text-sm font-semibold text-orange-600 hover:text-orange-700"
                >
                  {lastSyncedActivity.linkedWorkoutId ? 'Review run →' : 'View activity →'}
                </Link>
              </div>
            ) : null}

            {lastSyncedActivity?.distance != null &&
            lastSyncedActivity.distance > 0 &&
            lastSyncedActivity.duration != null &&
            lastSyncedActivity.duration > 0 &&
            !lastSyncedActivity.linkedWorkoutId ? (
              <div className="mb-6">
                <PaceContextCard
                  variant="embedded"
                  fromActivity={{
                    distanceMeters: lastSyncedActivity.distance,
                    durationSeconds: lastSyncedActivity.duration,
                  }}
                  goalPace5KSecPerMile={
                    typeof primaryGoal?.goalPace5K === 'number' ? primaryGoal.goalPace5K : null
                  }
                  goalTimeLabel={
                    typeof primaryGoal?.goalTime === 'string' ? primaryGoal.goalTime : null
                  }
                  title="Latest run vs your goal"
                />
              </div>
            ) : null}

            {paceNotifications.length > 0 && paceNotifications[0]?.summaryMessage ? (
              (() => {
                const top = paceNotifications[0]!;
                const weeklyRecap = isWeeklyRecapSummary(top.summaryMessage);
                return (
                  <div
                    className={`mb-4 rounded-lg border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm ${
                      top.adjustmentSecPerMile > 0
                        ? 'border-emerald-200 bg-emerald-50/90'
                        : weeklyRecap
                          ? 'border-violet-200 bg-violet-50/90'
                          : 'border-gray-200 bg-white'
                    }`}
                  >
                    <p className="text-gray-800 min-w-0">
                      <span className="font-medium">
                        {top.adjustmentSecPerMile > 0
                          ? '5K pace updated · '
                          : weeklyRecap
                            ? 'Your week in review · '
                            : 'Training note · '}
                      </span>
                      <span className="text-gray-700">{top.summaryMessage}</span>
                    </p>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {weeklyRecap ? (
                        <button
                          type="button"
                          onClick={() => {
                            router.push('/performance?weeklyReview=1');
                          }}
                          className="text-xs font-semibold text-orange-600 hover:text-orange-700"
                        >
                          Review &amp; confirm 5K
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={async () => {
                          const athleteId = LocalStorageAPI.getAthleteId();
                          if (!athleteId || !top) return;
                          try {
                            await api.patch(`/athlete/${athleteId}/pace-notifications`, {
                              logId: top.id,
                            });
                            setPaceNotifications((prev) => prev.filter((n) => n.id !== top.id));
                          } catch (e) {
                            console.error('dismiss pace notification', e);
                          }
                        }}
                        className="text-xs font-semibold text-gray-600 hover:text-gray-800"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : null}

            {!garminConnected && (
              <div className="rounded-xl border border-orange-200 bg-white p-4 flex flex-wrap items-center gap-4">
                <Image
                  src="/Garmin_Connect_app_1024x1024-02.png"
                  alt="Garmin Connect"
                  width={40}
                  height={40}
                  className="rounded-lg flex-shrink-0"
                />
                <div className="flex-1 min-w-[200px]">
                  <h3 className="text-sm font-semibold text-gray-900">Connect Garmin</h3>
                  <p className="text-sm text-gray-600">Push workouts to your watch and sync runs.</p>
                </div>
                <button
                  onClick={handleConnectGarmin}
                  disabled={connectingGarmin}
                  className="bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 rounded-lg text-sm font-semibold transition disabled:opacity-50 whitespace-nowrap"
                >
                  {connectingGarmin ? 'Connecting...' : 'Connect'}
                </button>
              </div>
            )}
          </div>
        </main>
      </div>
      {primaryRaceRegistryId && primaryRaceYmdForSheet && primaryGoal ? (
        <LogRaceResultSheet
          open={logResultOpen}
          onClose={() => setLogResultOpen(false)}
          raceRegistryId={primaryRaceRegistryId}
          raceName={String(goalRace?.name || 'Your race')}
          raceDateYmd={primaryRaceYmdForSheet}
          goalId={primaryGoal.id}
          signupId={primarySignupIdForGoalRace}
          onSaved={() => {
            void refreshPrimaryRaceResult();
            void loadHome();
          }}
        />
      ) : null}
      {primaryGoal?.id && goalIsCompleteForModal && raceName ? (
        <RaceCompleteModal
          open={raceCompleteModalOpen}
          onClose={() => setRaceCompleteModalOpen(false)}
          goalId={primaryGoal.id}
          raceName={String(raceName)}
          onComplete={() => {
            void refreshPrimaryRaceResult();
            void loadHome();
          }}
        />
      ) : null}
    </div>
  );
}
