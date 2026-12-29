/**
 * Garmin Training Service
 * Assembles workouts + segments into Garmin format
 * 
 * This is the ONLY place that knows about Garmin's structure.
 * Everything else uses our clean workout/segment model.
 */

import {
  GarminWorkout,
  GarminWorkoutStep,
  GarminIntensity,
  GarminDurationType,
  GarminTargetType,
  GarminSport,
  GarminRepeatType,
  convertMilesToMeters,
  convertMinutesToSeconds,
} from "./types";
import {
  KM_PER_MILE,
  normalizePaceTargetEncodingVersion,
  paceTargetStoredToGarminSecPerKm,
  secondsPerMileToSecondsPerKm,
} from "../workout-generator/pace-calculator";
import {
  isPairRecovery,
  isRecoveryTitle,
  normalizeStoredDistanceMiles,
} from "@/lib/training/segment-summary";
import type { WorkoutBody, WorkoutBodySegment } from "@/lib/training/workout-body-types";

/** Garmin running SPEED targets: meters per second (approx. 1.2–7.5 m/s). */
const MIN_RUN_SPEED_MPS = 1.2;
const MAX_RUN_SPEED_MPS = 7.5;

/**
 * Pace as seconds per kilometer → speed in m/s.
 * Uses mph = 3600 / secPerMile then mps = mph × 0.44704 (equivalent to 1000 / secPerKm).
 */
function paceSecKmToSpeedMps(secPerKm: number): number {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) {
    throw new Error(`Garmin pace→speed: invalid sec/km (${secPerKm})`);
  }
  const secPerMile = secPerKm * KM_PER_MILE;
  const mph = 3600 / secPerMile;
  return mph * 0.44704;
}

function roundSpeedMps(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function assertRunningSpeedMps(mps: number, label: string): void {
  if (!Number.isFinite(mps) || mps < MIN_RUN_SPEED_MPS || mps > MAX_RUN_SPEED_MPS) {
    throw new Error(
      `Garmin ${label}: speed ${mps} m/s outside allowed running range [${MIN_RUN_SPEED_MPS}, ${MAX_RUN_SPEED_MPS}]`
    );
  }
}

/**
 * Store PACE (sec/km after encoding fix) on the wire as SPEED (m/s).
 * Slower pace (larger sec/km) → lower m/s; faster → higher m/s.
 */
function applyPaceBandAsGarminSpeed(
  step: GarminWorkoutStep,
  secKmFast: number,
  secKmSlow: number,
  stepOrder: number,
  role: "primary" | "secondary"
): void {
  const fast = Math.min(secKmFast, secKmSlow);
  const slow = Math.max(secKmFast, secKmSlow);
  const mpsHigh = roundSpeedMps(paceSecKmToSpeedMps(fast));
  const mpsLow = roundSpeedMps(paceSecKmToSpeedMps(slow));
  assertRunningSpeedMps(mpsLow, `${role} speed low`);
  assertRunningSpeedMps(mpsHigh, `${role} speed high`);

  const secPerMileFast = fast * KM_PER_MILE;
  const secPerMileSlow = slow * KM_PER_MILE;
  console.log(
    "[GARMIN_PACE_TO_SPEED]",
    JSON.stringify({
      role,
      stepOrder,
      paceSecPerKmFast: fast,
      paceSecPerKmSlow: slow,
      paceSecPerMileFast: Math.round(secPerMileFast),
      paceSecPerMileSlow: Math.round(secPerMileSlow),
      mphFast: roundSpeedMps(3600 / secPerMileFast),
      mphSlow: roundSpeedMps(3600 / secPerMileSlow),
      mpsLow,
      mpsHigh,
      targetType: "SPEED",
    })
  );

  if (role === "primary") {
    step.targetType = GarminTargetType.SPEED;
    step.targetValueLow = mpsLow;
    step.targetValueHigh = mpsHigh;
    step.targetValue = undefined;
  } else {
    step.secondaryTargetType = GarminTargetType.SPEED;
    step.secondaryTargetValueLow = mpsLow;
    step.secondaryTargetValueHigh = mpsHigh;
    step.secondaryTargetValue = undefined;
  }
}

export interface WorkoutSegment {
  id: string;
  workoutId: string;
  stepOrder: number;
  title: string;
  intensity?: string | null;
  durationType: "DISTANCE" | "TIME";
  durationValue: number; // Miles (if DISTANCE) or minutes (if TIME)
  targets?: Array<{
    type: string; // "PACE", "HEART_RATE", "SPEED", etc.
    valueLow?: number;
    valueHigh?: number;
    value?: number; // Single value if no range
  }>;
  repeatCount?: number;
  notes?: string;
  paceTargetEncodingVersion?: number;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
}

export interface Workout {
  id: string;
  title: string;
  workoutType: string;
  description?: string;
  segments: WorkoutSegment[];
}

/**
 * Assemble Garmin workout from our workout + segments
 * This is the ONLY conversion function - clean and extensible
 */
function bodySegmentDurationValue(seg: WorkoutBodySegment): number {
  if (seg.durationType === "TIME") {
    return convertMinutesToSeconds(seg.durationValue);
  }
  if (seg.distanceUnit === "meters") {
    return seg.durationValue;
  }
  return convertMilesToMeters(seg.durationValue);
}

function buildGarminStepFromBodySegment(
  stepOrder: number,
  seg: WorkoutBodySegment
): GarminWorkoutStep {
  const pseudo: WorkoutSegment = {
    id: `body-${stepOrder}`,
    workoutId: "body",
    stepOrder,
    title: seg.title,
    intensity: seg.intensity,
    durationType: seg.durationType,
    durationValue:
      seg.durationType === "TIME"
        ? seg.durationValue
        : seg.distanceUnit === "meters"
          ? seg.durationValue / 1609.34
          : seg.durationValue,
    targets:
      seg.paceSecPerMileLow != null && seg.paceSecPerMileHigh != null
        ? [
            {
              type: "PACE",
              valueLow: secondsPerMileToSecondsPerKm(
                Math.min(seg.paceSecPerMileLow, seg.paceSecPerMileHigh)
              ),
              valueHigh: secondsPerMileToSecondsPerKm(
                Math.max(seg.paceSecPerMileLow, seg.paceSecPerMileHigh)
              ),
            },
          ]
        : undefined,
    paceTargetEncodingVersion: 2,
  };
  const step = buildSegmentStep(stepOrder, pseudo);
  if (seg.durationType === "DISTANCE" && seg.distanceUnit === "meters") {
    step.durationValue = bodySegmentDurationValue(seg);
  }
  return step;
}

function isBodyRecoverySegment(seg: WorkoutBodySegment): boolean {
  return seg.intensity === "RECOVERY" || isRecoveryTitle(seg.title);
}

export function buildGarminStepsFromWorkoutBody(body: WorkoutBody): GarminWorkoutStep[] {
  const steps: GarminWorkoutStep[] = [];
  let garminStepOrder = 1;
  for (const block of body.workBlocks) {
    if (block.repeatCount <= 1 || block.segments.length === 0) {
      for (const seg of block.segments) {
        steps.push(buildGarminStepFromBodySegment(garminStepOrder++, seg));
      }
      continue;
    }
    const nested = block.segments.map((seg, idx) =>
      buildGarminStepFromBodySegment(idx + 1, seg)
    );
    const skipLastRest =
      block.segments.length > 0 &&
      isBodyRecoverySegment(block.segments[block.segments.length - 1]!);
    steps.push({
      stepOrder: garminStepOrder++,
      type: "WorkoutRepeatStep",
      repeatType: GarminRepeatType.REPEAT_UNTIL_STEPS_CMPLT,
      repeatValue: block.repeatCount,
      ...(skipLastRest ? { skipLastRestStep: true } : {}),
      steps: nested,
    });
  }
  return steps;
}

export function assembleGarminWorkoutFromWorkoutBody(params: {
  title: string;
  workoutType: string;
  description?: string;
  body: WorkoutBody;
}): GarminWorkout {
  const steps = buildGarminStepsFromWorkoutBody(params.body);
  let totalDistanceMeters = 0;
  for (const block of params.body.workBlocks) {
    const reps = Math.max(1, block.repeatCount);
    const skipLast =
      block.repeatCount > 1 &&
      block.segments.length > 0 &&
      isBodyRecoverySegment(block.segments[block.segments.length - 1]!);
    for (let r = 0; r < reps; r++) {
      const isLast = r === reps - 1;
      for (let i = 0; i < block.segments.length; i++) {
        if (isLast && skipLast && i === block.segments.length - 1) continue;
        const seg = block.segments[i]!;
        if (seg.durationType === "DISTANCE") {
          totalDistanceMeters +=
            seg.distanceUnit === "meters"
              ? seg.durationValue
              : convertMilesToMeters(seg.durationValue);
        }
      }
    }
  }
  return {
    workoutName: params.title,
    description: params.description,
    sport: mapWorkoutTypeToSport(params.workoutType),
    estimatedDistanceInMeters:
      totalDistanceMeters > 0 ? Math.round(totalDistanceMeters) : undefined,
    steps,
  };
}

export function assembleGarminWorkout(workout: Workout): GarminWorkout {
  const sport = mapWorkoutTypeToSport(workout.workoutType);
  
  // Build steps from segments
  const steps = buildStepsFromSegments(workout.segments);
  
  // Calculate total distance (for display)
  const totalDistanceMeters = workout.segments.reduce((sum, seg) => {
    if (seg.durationType === "DISTANCE") {
      const reps = seg.repeatCount && seg.repeatCount > 1 ? seg.repeatCount : 1;
      let segmentMeters =
        convertMilesToMeters(normalizeStoredDistanceMiles(seg.durationValue)) * reps;
      if (seg.repeatCount && seg.repeatCount > 1 && hasInlineRecovery(seg)) {
        const rt = seg.recoveryDurationType;
        const rv = seg.recoveryDurationValue;
        if (rt === "DISTANCE" && rv != null && Number(rv) > 0) {
          segmentMeters +=
            convertMilesToMeters(normalizeStoredDistanceMiles(Number(rv))) * reps;
        }
      }
      return sum + segmentMeters;
    }
    return sum;
  }, 0);
  
  return {
    workoutName: workout.title,
    description: workout.description,
    sport,
    estimatedDistanceInMeters: totalDistanceMeters > 0 ? totalDistanceMeters : undefined,
    steps,
  };
}

/** Second leg of a collapsed multi-step repeat (e.g. Work 4× + Easy jog). */
function isCollapsedCycleRecoveryLeg(work: WorkoutSegment, next: WorkoutSegment): boolean {
  if ((work.repeatCount ?? 0) <= 1) return false;
  if ((next.repeatCount ?? 1) > 1) return false;
  if (work.durationType !== next.durationType) return false;
  if ((work.intensity ?? "").toUpperCase() === "RECOVERY" || isRecoveryTitle(work.title ?? "")) {
    return false;
  }
  if ((next.intensity ?? "").toUpperCase() === "RECOVERY") return true;
  const nt = (next.title ?? "").trim().toLowerCase();
  if (isRecoveryTitle(next.title ?? "")) return true;
  return nt === "easy" || nt.includes("steady") || nt.includes("jog");
}

function hasInlineRecovery(segment: WorkoutSegment): boolean {
  const t = segment.recoveryDurationType;
  if (!t || t === "NONE") return false;
  const v = segment.recoveryDurationValue;
  return (
    (t === "DISTANCE" || t === "TIME") &&
    v != null &&
    Number.isFinite(Number(v)) &&
    Number(v) > 0
  );
}

function syntheticRecoverySegment(work: WorkoutSegment): WorkoutSegment {
  const t = work.recoveryDurationType!;
  const v = Number(work.recoveryDurationValue);
  return {
    id: `${work.id}_recovery`,
    workoutId: work.workoutId,
    stepOrder: work.stepOrder,
    title: "Recovery",
    intensity: "RECOVERY",
    durationType: t === "TIME" ? "TIME" : "DISTANCE",
    durationValue: v,
    paceTargetEncodingVersion: work.paceTargetEncodingVersion,
  };
}

/**
 * Build Garmin steps from our segments
 * Uses segment.stepOrder to match Garmin's stepOrder field
 */
function buildStepsFromSegments(segments: WorkoutSegment[]): GarminWorkoutStep[] {
  const steps: GarminWorkoutStep[] = [];
  let garminStepOrder = 1;

  const sortedSegments = [...segments].sort((a, b) => a.stepOrder - b.stepOrder);

  for (let i = 0; i < sortedSegments.length; i++) {
    const segment = sortedSegments[i]!;
    const next = sortedSegments[i + 1];

    const inlineRec = hasInlineRecovery(segment);
    const mergedRowRec =
      Boolean(segment.repeatCount && segment.repeatCount > 1) &&
      Boolean(next && (isPairRecovery(segment, next) || isCollapsedCycleRecoveryLeg(segment, next)));

    if (segment.repeatCount && segment.repeatCount > 1) {
      const recSeg = inlineRec
        ? syntheticRecoverySegment(segment)
        : mergedRowRec
          ? next!
          : null;
      if (!inlineRec && mergedRowRec) i++;

      const nestedSteps = recSeg
        ? [buildSegmentStep(1, segment), buildSegmentStep(2, recSeg)]
        : [buildSegmentStep(1, segment)];

      steps.push({
        stepOrder: garminStepOrder++,
        type: "WorkoutRepeatStep",
        repeatType: GarminRepeatType.REPEAT_UNTIL_STEPS_CMPLT,
        repeatValue: segment.repeatCount,
        steps: nestedSteps,
      });
      continue;
    }

    steps.push(buildSegmentStep(garminStepOrder++, segment));
  }

  return steps;
}

/**
 * Build a single Garmin step from our segment
 * Handles conversion: minutes → seconds, miles → meters, targets JSON → Garmin format
 */
function buildSegmentStep(stepOrder: number, segment: WorkoutSegment): GarminWorkoutStep {
  const paceEnc = normalizePaceTargetEncodingVersion(segment.paceTargetEncodingVersion);
  const step: GarminWorkoutStep = {
    stepOrder,
    type: "WorkoutStep",
    intensity: mapIntensityFromStored(segment.intensity, segment.title),
    description: segment.title,
    durationType: segment.durationType === "DISTANCE" 
      ? GarminDurationType.DISTANCE 
      : GarminDurationType.TIME,
    durationValue: segment.durationType === "DISTANCE"
      ? convertMilesToMeters(normalizeStoredDistanceMiles(segment.durationValue))
      : convertMinutesToSeconds(segment.durationValue),
  };
  
  // Running workouts allow one target. Pace wins when heart rate is also set.
  const rawTargets = segment.targets ?? [];
  const paceTarget = rawTargets.find((t) => String(t.type ?? "").toUpperCase() === "PACE");
  const primaryTarget = paceTarget ?? rawTargets[0];
  if (primaryTarget) {
    const targetType = primaryTarget.type.toUpperCase() as keyof typeof GarminTargetType;
    
    if (GarminTargetType[targetType]) {
      step.targetType = GarminTargetType[targetType];
      
      const mapPace = (n: number | undefined): number | undefined => {
        if (n === undefined) return undefined;
        return paceTargetStoredToGarminSecPerKm(n, paceEnc);
      };

      // PACE in DB is sec/km (v1/v2 normalized). Garmin devices handle SPEED (m/s) more reliably.
      if (GarminTargetType[targetType] === GarminTargetType.PACE) {
        const lo =
          primaryTarget.valueLow !== undefined
            ? mapPace(primaryTarget.valueLow)
            : undefined;
        const hi =
          primaryTarget.valueHigh !== undefined
            ? mapPace(primaryTarget.valueHigh)
            : undefined;
        const single =
          primaryTarget.value !== undefined ? mapPace(primaryTarget.value) : undefined;

        let secFast: number | undefined;
        let secSlow: number | undefined;
        if (lo !== undefined && hi !== undefined) {
          secFast = lo;
          secSlow = hi;
        } else if (single !== undefined) {
          secFast = single;
          secSlow = single;
        } else if (lo !== undefined) {
          secFast = lo;
          secSlow = lo;
        } else if (hi !== undefined) {
          secFast = hi;
          secSlow = hi;
        }

        if (secFast !== undefined && secSlow !== undefined) {
          applyPaceBandAsGarminSpeed(step, secFast, secSlow, stepOrder, "primary");
        }
      } else {
        if (primaryTarget.valueLow !== undefined) {
          step.targetValueLow = primaryTarget.valueLow;
        }
        if (primaryTarget.valueHigh !== undefined) {
          step.targetValueHigh = primaryTarget.valueHigh;
        }
        if (primaryTarget.value !== undefined && step.targetValueLow === undefined) {
          step.targetValue = primaryTarget.value;
        }
      }
    }
  } else {
    // No targets, default to OPEN
    step.targetType = GarminTargetType.OPEN;
  }
  
  return step;
}

/**
 * Map workout type to Garmin sport
 */
function mapWorkoutTypeToSport(workoutType: string): GarminSport {
  switch (workoutType.toLowerCase()) {
    case "intervals":
    case "tempo":
    case "longrun":
    case "race":
    case "easy":
    case "speed":
      return GarminSport.RUNNING;
    case "strength":
      return GarminSport.RUNNING; // Or could be different sport
    default:
      return GarminSport.RUNNING;
  }
}

/** Map stored body intensity to Garmin. Title sniffing is a last resort for old rows. */
function mapIntensityFromStored(
  intensity: string | null | undefined,
  title: string
): GarminIntensity {
  const stored = (intensity ?? "").trim().toUpperCase();
  if (stored === "WARMUP") return GarminIntensity.WARMUP;
  if (stored === "COOLDOWN") return GarminIntensity.COOLDOWN;
  if (stored === "RECOVERY") return GarminIntensity.RECOVERY;
  if (stored === "INTERVAL") return GarminIntensity.INTERVAL;
  if (stored === "ACTIVE") return GarminIntensity.ACTIVE;

  const lower = title.toLowerCase();
  if (lower.includes("warmup") || lower.includes("warm-up")) {
    return GarminIntensity.WARMUP;
  }
  if (lower.includes("cooldown") || lower.includes("cool-down")) {
    return GarminIntensity.COOLDOWN;
  }
  if (lower.includes("recovery")) {
    return GarminIntensity.RECOVERY;
  }
  if (/\brest\b/.test(lower)) {
    return GarminIntensity.REST;
  }
  if (lower.includes("interval") || lower.includes("repeat")) {
    return GarminIntensity.INTERVAL;
  }
  return GarminIntensity.ACTIVE;
}
