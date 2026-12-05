"use client";

import { ExternalLink, Eye, Loader2, Send } from "lucide-react";
import SaveStatusPill, {
  type AutoSaveStatus,
} from "@/components/runclub/edit/SaveStatusPill";
import {
  instanceStaffStateBadgeClasses,
  instanceStaffStateLabel,
} from "@/lib/runmanage/instance-staff-state";
import { runStaffVisibility } from "@/lib/runmanage/run-staff-visibility";
import type { RunInstanceSummary } from "@/lib/runmanage/run-instance-summary";

type Props = {
  autoSaveStatus: AutoSaveStatus;
  run: Pick<RunInstanceSummary, "published" | "workflowStatus"> | null;
  cityRunType?: string | null;
  isFounder?: boolean;
  onSubmitForReview?: () => void;
  submitting?: boolean;
  onTogglePublished?: () => void;
  togglingPublished?: boolean;
  onSaveAndPreview: () => void;
  saving?: boolean;
  saveLabel?: string;
  previewPublicUrl?: string | null;
};

function lifecycleFromRun(
  run: Pick<RunInstanceSummary, "published" | "workflowStatus"> | null
): "no_built" | "built" | "submitted" | "live" {
  if (!run) return "no_built";
  if (run.published) return "live";
  if (run.workflowStatus === "SUBMITTED") return "submitted";
  return "built";
}

export default function WizardInstanceToolbar({
  autoSaveStatus,
  run,
  cityRunType = null,
  isFounder = false,
  onSubmitForReview,
  submitting = false,
  onTogglePublished,
  togglingPublished = false,
  onSaveAndPreview,
  saving = false,
  saveLabel = "Preview public page",
  previewPublicUrl,
}: Props) {
  const isShakeout = cityRunType === "RACE_SHAKEOUT";
  const lifecycle = lifecycleFromRun(run);
  const vis = run
    ? runStaffVisibility({
        cityRunType,
        published: run.published,
        workflowStatus: run.workflowStatus,
      })
    : null;

  const canSubmit = !isShakeout && !isFounder && lifecycle === "built" && onSubmitForReview;
  const canPublishClub = !isShakeout && isFounder && lifecycle !== "live" && onTogglePublished;
  const canPublishHub = isShakeout && run && !run.published && onTogglePublished;
  const canUnpublishHub = isShakeout && run?.published && onTogglePublished;

  return (
    <div className="mt-4 space-y-3 border-t border-gray-200 pt-4">
      {!isShakeout ? (
        <p className="text-[10px] text-gray-500">
          Gray = not started · Yellow = in progress · Green = done
        </p>
      ) : (
        <p className="text-[10px] text-gray-500">Hub shakeout — publish makes this row live on the race hub.</p>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {isShakeout ? "Race hub" : "Instance"}
        </span>
        <SaveStatusPill status={autoSaveStatus} />
      </div>

      {run && vis ? (
        <span
          className={`inline-flex w-full justify-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${vis.primaryBadgeClass}`}
        >
          {vis.primaryLabel}
        </span>
      ) : null}

      {canSubmit ? (
        <button
          type="button"
          disabled={submitting}
          onClick={onSubmitForReview}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          Submit for review
        </button>
      ) : null}

      {canPublishClub ? (
        <button
          type="button"
          disabled={togglingPublished}
          onClick={onTogglePublished}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {togglingPublished ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ExternalLink className="h-4 w-4" />
          )}
          Publish live
        </button>
      ) : null}

      {canPublishHub ? (
        <button
          type="button"
          disabled={togglingPublished}
          onClick={onTogglePublished}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {togglingPublished ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ExternalLink className="h-4 w-4" />
          )}
          Publish to race hub
        </button>
      ) : null}

      {canUnpublishHub ? (
        <button
          type="button"
          disabled={togglingPublished}
          onClick={onTogglePublished}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
        >
          {togglingPublished ? "Updating…" : "Take offline from hub"}
        </button>
      ) : null}

      {previewPublicUrl ? (
        <a
          href={previewPublicUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
        >
          <ExternalLink className="h-4 w-4" />
          Preview public page
        </a>
      ) : (
        <button
          type="button"
          onClick={onSaveAndPreview}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
          {saveLabel}
        </button>
      )}

      <p className="text-[11px] leading-snug text-gray-500">
        {isShakeout
          ? "Edits auto-save to prod. Hub publish does not use club submit/approve."
          : "Edits auto-save once built. Submit sends to founder review without going live."}
      </p>
    </div>
  );
}

export { instanceStaffStateLabel, instanceStaffStateBadgeClasses };