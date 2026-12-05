import {
  instanceStaffState,
  instanceStaffStateBadgeClasses,
  instanceStaffStateLabel,
  type InstanceStaffState,
} from "@/lib/runmanage/instance-staff-state";

export type RunStaffVisibilityShape = {
  cityRunType?: string | null;
  published?: boolean | null;
  workflowStatus?: string | null;
};

export type RunStaffVisibility = {
  isShakeout: boolean;
  primaryLabel: string;
  primaryBadgeClass: string;
  secondaryLabel: string | null;
  showWorkout: boolean;
  showSubmitReview: boolean;
  showSeriesLifecycle: boolean;
  publishCta: "hub" | "app" | "none";
};

export function runStaffVisibility(run: RunStaffVisibilityShape): RunStaffVisibility {
  const isShakeout = run.cityRunType === "RACE_SHAKEOUT";

  if (isShakeout) {
    const live = run.published === true;
    return {
      isShakeout: true,
      primaryLabel: live ? "Live on race hub" : "Not on race hub",
      primaryBadgeClass: live
        ? "bg-emerald-100 text-emerald-900 ring-emerald-600/30"
        : "bg-gray-100 text-gray-800 ring-gray-300",
      secondaryLabel: "Saved on prod",
      showWorkout: false,
      showSubmitReview: false,
      showSeriesLifecycle: false,
      publishCta: "hub",
    };
  }

  const state: InstanceStaffState = instanceStaffState({
    published: Boolean(run.published),
    workflowStatus: run.workflowStatus ?? "DEVELOP",
  });

  return {
    isShakeout: false,
    primaryLabel: instanceStaffStateLabel(state),
    primaryBadgeClass: instanceStaffStateBadgeClasses(state),
    secondaryLabel: null,
    showWorkout: true,
    showSubmitReview: true,
    showSeriesLifecycle: true,
    publishCta: "app",
  };
}

export function statusLabelForManageList(run: RunStaffVisibilityShape & { workflowStatus?: string | null }): {
  label: string;
  className: string;
} {
  const vis = runStaffVisibility(run);
  if (vis.isShakeout) {
    return { label: vis.primaryLabel, className: vis.primaryBadgeClass };
  }
  const status = (run.workflowStatus || "DEVELOP").toUpperCase();
  const workflowClass =
    status === "APPROVED"
      ? "bg-green-100 text-green-700"
      : status === "SUBMITTED"
        ? "bg-blue-50 text-blue-800"
        : status === "PENDING"
          ? "bg-yellow-50 text-yellow-800"
          : "bg-gray-100 text-gray-700";
  return {
    label: status.charAt(0) + status.slice(1).toLowerCase(),
    className: workflowClass,
  };
}