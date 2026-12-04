'use client';

import Link from 'next/link';
import { addCalendarDays, dateKeyFromDate, formatCalendarDate } from '@/lib/calendar-date';

type RunItem = {
  id: string;
  title: string;
  runDay: string;
  timezone: string | null;
  citySlug: string;
  meetUpPoint: string;
  gorunPath: string;
};

type Props = {
  runs: RunItem[];
};

function weekdaySundayZero(runDay: string): number {
  let [year, month, day] = runDay.split('-').map(Number);
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  if (month < 3) year -= 1;
  return (year + Math.floor(year / 4) - Math.floor(year / 100) + Math.floor(year / 400) + offsets[month - 1] + day) % 7;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function HubWeeklyRunStrip({ runs }: Props) {
  const today = dateKeyFromDate(new Date());
  const weekday = weekdaySundayZero(today);
  const weekStart = addCalendarDays(today, weekday === 0 ? -6 : 1 - weekday);
  const weekDays = Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i));

  const runsByDay = new Map<string, RunItem[]>();
  for (const run of runs) {
    const key = run.runDay;
    const list = runsByDay.get(key) ?? [];
    list.push(run);
    runsByDay.set(key, list);
  }

  const weekEnd = addCalendarDays(weekStart, 7);
  const weekRuns = runs.filter((r) => r.runDay >= weekStart && r.runDay < weekEnd);

  if (weekRuns.length === 0 && runs.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-5">
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">
          This week&apos;s runs
        </h2>
        <p className="text-sm text-gray-600 mt-2">No upcoming runs scheduled yet.</p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">
          This week&apos;s runs
        </h2>
        <p className="text-xs text-gray-500 mt-1">Hosted runs on the calendar this week.</p>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekDays.map((key, i) => {
          const dayRuns = runsByDay.get(key) ?? [];
          const isToday = today === key;
          return (
            <div
              key={key}
              className={`rounded-lg border p-2 min-h-[4.5rem] ${
                isToday ? 'border-orange-300 bg-orange-50/50' : 'border-gray-100 bg-gray-50'
              }`}
            >
              <p className="text-[10px] font-semibold text-gray-500 uppercase">{DAY_LABELS[i]}</p>
              <p className="text-xs font-medium text-gray-800">{Number(key.slice(8, 10))}</p>
              {dayRuns.length > 0 ? (
                <ul className="mt-1 space-y-1">
                  {dayRuns.map((run) => (
                    <li key={run.id}>
                      <Link
                        href={run.gorunPath.startsWith('/') ? run.gorunPath : `/${run.gorunPath}`}
                        className="block text-[10px] font-semibold text-orange-700 line-clamp-2 hover:underline"
                      >
                        {run.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[10px] text-gray-400 mt-1">—</p>
              )}
            </div>
          );
        })}
      </div>

      {runs.length > weekRuns.length ? (
        <ul className="space-y-2 pt-2 border-t border-gray-100">
          <p className="text-xs font-semibold text-gray-500 uppercase">Later</p>
          {runs
            .filter((r) => !weekRuns.some((w) => w.id === r.id))
            .slice(0, 5)
            .map((r) => (
              <li key={r.id}>
                <Link
                  href={r.gorunPath.startsWith('/') ? r.gorunPath : `/${r.gorunPath}`}
                  className="block rounded-lg border border-gray-100 bg-gray-50 p-2 text-sm hover:border-orange-200"
                >
                  <span className="font-medium text-gray-900">{r.title}</span>
                  <span className="block text-xs text-gray-500 mt-0.5">
                    {formatCalendarDate(r.runDay)} · {r.citySlug}
                  </span>
                </Link>
              </li>
            ))}
        </ul>
      ) : null}
    </section>
  );
}
