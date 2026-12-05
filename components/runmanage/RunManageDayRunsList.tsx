"use client";

import Link from "next/link";
import { Calendar, Edit, Eye, MapPin } from "lucide-react";
import {
  COCKPIT_BUCKET_META,
  cockpitBucketForRun,
} from "@/lib/runmanage/run-cockpit-buckets";
import { statusLabelForManageList } from "@/lib/runmanage/run-staff-visibility";

export type DayRunListRow = {
  id: string;
  title: string;
  runDay: string;
  startTimeHour: number | null;
  startTimeMinute: number | null;
  startTimePeriod: string | null;
  meetUpPoint: string | null;
  cityRunType?: string | null;
  published?: boolean | null;
  workflowStatus?: string | null;
  raceRegistryId?: string | null;
};

function formatTime(hour: number | null, minute: number | null, period: string | null) {
  if (hour === null || minute === null) return "—";
  return `${hour}:${minute.toString().padStart(2, "0")} ${period || "AM"}`;
}

type Props = {
  runs: DayRunListRow[];
  emptyMessage?: string;
};

export function RunManageDayRunsList({ runs, emptyMessage = "No runs on this day." }: Props) {
  if (runs.length === 0) {
    return <p className="text-sm text-gray-600">{emptyMessage}</p>;
  }

  return (
    <ul className="space-y-2">
      {runs.map((run) => {
        const bucket = cockpitBucketForRun(run);
        const typeLabel = bucket ? COCKPIT_BUCKET_META[bucket].label : "Other";
        const status = statusLabelForManageList(run);
        return (
          <li
            key={run.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="font-medium text-gray-900">{run.title}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-600">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-gray-400" />
                  {formatTime(run.startTimeHour, run.startTimeMinute, run.startTimePeriod)}
                </span>
                <span className="inline-flex min-w-0 items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                  <span className="truncate">{run.meetUpPoint ?? "—"}</span>
                </span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-gray-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-600 ring-1 ring-inset ring-gray-200">
                  {typeLabel}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${status.className}`}
                >
                  {status.label}
                </span>
                <span className="font-mono text-[10px] text-gray-400" title="Prod city_runs.id">
                  {run.id}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              <Link
                href={`/runmanage/runs/${encodeURIComponent(run.id)}?mode=view`}
                className="rounded-md border border-gray-300 p-1.5 hover:bg-gray-50"
                title="View"
              >
                <Eye className="h-4 w-4" />
              </Link>
              <Link
                href={`/runmanage/runs/${encodeURIComponent(run.id)}?mode=edit`}
                className="rounded-md border border-gray-300 p-1.5 hover:bg-gray-50"
                title="Edit"
              >
                <Edit className="h-4 w-4" />
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function dayRunCompositionSummary(runs: DayRunListRow[]): string {
  const counts = new Map<string, number>();
  for (const run of runs) {
    const bucket = cockpitBucketForRun(run) ?? "other";
    const label = bucket === "other" ? "Other" : COCKPIT_BUCKET_META[bucket].label;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const parts = [...counts.entries()].map(([label, n]) => `${n} ${label.toLowerCase()}`);
  return `${runs.length} run${runs.length === 1 ? "" : "s"}${parts.length ? ` · ${parts.join(" · ")}` : ""}`;
}