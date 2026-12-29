export const BODY_INTENSITIES = [
  "WARMUP",
  "COOLDOWN",
  "ACTIVE",
  "RECOVERY",
  "INTERVAL",
] as const;

export type BodyIntensity = (typeof BODY_INTENSITIES)[number];

export type SegmentDraft = {
  title: string;
  durationType: "DISTANCE" | "TIME";
  durationValue: string;
  distanceUnit: "miles" | "meters";
  paceBandDisplay: string;
  hrTargetBpm: string;
  intensity: BodyIntensity;
};

export type WorkBlockDraft = {
  title: string;
  repeatCount: string;
  segments: SegmentDraft[];
};

export type WorkoutBodyDraft = {
  workBlocks: WorkBlockDraft[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  if (v == null) return "";
  return String(v);
}

function intensityOf(raw: unknown, title: string): BodyIntensity {
  if (typeof raw === "string" && (BODY_INTENSITIES as readonly string[]).includes(raw)) {
    return raw as BodyIntensity;
  }
  const t = title.toLowerCase();
  if (t.includes("warmup") || t.includes("warm-up")) return "WARMUP";
  if (t.includes("cooldown") || t.includes("cool-down")) return "COOLDOWN";
  if (t.includes("recovery") || t.includes("jog") || t.includes("rest")) return "RECOVERY";
  return "ACTIVE";
}

export function emptySegment(partial?: Partial<SegmentDraft>): SegmentDraft {
  return {
    title: "",
    durationType: "DISTANCE",
    durationValue: "",
    distanceUnit: "miles",
    paceBandDisplay: "",
    hrTargetBpm: "",
    intensity: "ACTIVE",
    ...partial,
  };
}

export function emptyWorkBlock(partial?: Partial<WorkBlockDraft>): WorkBlockDraft {
  return {
    title: "Work",
    repeatCount: "1",
    segments: [emptySegment({ title: "Main set" })],
    ...partial,
  };
}

export function formatDurationLabel(seg: SegmentDraft): string {
  const v = seg.durationValue.trim();
  if (!v) return "";
  if (seg.durationType === "TIME") return `${v} min`;
  return seg.distanceUnit === "meters" ? `${v} m` : `${v} mi`;
}

function paceBandFromRaw(raw: Record<string, unknown>): string {
  const low = raw.paceSecPerMileLow;
  const high = raw.paceSecPerMileHigh;
  if (low != null && high != null && Number.isFinite(Number(low)) && Number.isFinite(Number(high))) {
    const a = Math.round(Number(low));
    const b = Math.round(Number(high));
    const fmt = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = String(sec % 60).padStart(2, "0");
      return `${m}:${s}`;
    };
    return `${fmt(Math.min(a, b))}–${fmt(Math.max(a, b))}`;
  }
  return "";
}

function segmentFromRaw(raw: unknown): SegmentDraft | null {
  if (!isRecord(raw)) return null;
  const title = str(raw.title).trim();
  if (!title) return null;
  const durationType = raw.durationType === "TIME" ? "TIME" : "DISTANCE";
  return emptySegment({
    title,
    durationType,
    durationValue: str(raw.durationValue),
    distanceUnit: raw.distanceUnit === "meters" ? "meters" : "miles",
    paceBandDisplay: paceBandFromRaw(raw),
    hrTargetBpm: str(raw.hrTargetBpm),
    intensity: intensityOf(raw.intensity, title),
  });
}

function blockFromRaw(raw: unknown): WorkBlockDraft | null {
  if (!isRecord(raw)) return null;
  const segsRaw = raw.segments;
  if (!Array.isArray(segsRaw) || segsRaw.length === 0) return null;
  const segments = segsRaw
    .map(segmentFromRaw)
    .filter((s): s is SegmentDraft => Boolean(s));
  if (segments.length === 0) return null;
  const rawTitle = str(raw.title).trim();
  const fallbackSegmentTitle = segments[0]!.title.trim();
  const blockTitle =
    rawTitle && rawTitle.toLowerCase() !== fallbackSegmentTitle.toLowerCase()
      ? rawTitle
      : rawTitle || (segments.length > 1 ? "Work" : fallbackSegmentTitle);
  return {
    title: blockTitle,
    repeatCount: str(raw.repeatCount) || "1",
    segments,
  };
}

export function workoutBodyDraftFromUnknown(raw: unknown): WorkoutBodyDraft | null {
  let json = raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      json = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(json) || !Array.isArray(json.workBlocks)) return null;
  const workBlocks = json.workBlocks
    .map(blockFromRaw)
    .filter((b): b is WorkBlockDraft => Boolean(b));
  if (workBlocks.length === 0) return null;
  return { workBlocks };
}

function parsePaceBandDisplay(display: string): { low: number; high: number } | null {
  const t = display.trim().replace(/\/mi$/i, "").trim();
  if (!t) return null;
  const parseOne = (s: string) => {
    const m = s.trim().match(/^(\d+):(\d{2})$/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const parts = t.split(/[–—-]/);
  if (parts.length === 1) {
    const single = parseOne(parts[0]!);
    if (single == null) return null;
    return { low: single, high: single };
  }
  if (parts.length !== 2) return null;
  const a = parseOne(parts[0]!);
  const b = parseOne(parts[1]!);
  if (a == null || b == null) return null;
  return { low: Math.min(a, b), high: Math.max(a, b) };
}

function serializeSegment(seg: SegmentDraft): Record<string, unknown> | null {
  const title = seg.title.trim();
  if (!title) return null;
  const durationValue = Number(seg.durationValue);
  if (!Number.isFinite(durationValue) || durationValue < 0) return null;
  const out: Record<string, unknown> = {
    title,
    durationType: seg.durationType,
    durationValue,
    intensity: seg.intensity === "INTERVAL" ? "ACTIVE" : seg.intensity,
  };
  if (seg.durationType === "DISTANCE") out.distanceUnit = seg.distanceUnit;
  const band = parsePaceBandDisplay(seg.paceBandDisplay);
  if (band) {
    out.paceSecPerMileLow = band.low;
    out.paceSecPerMileHigh = band.high;
  }
  const hr = Number(seg.hrTargetBpm);
  if (Number.isFinite(hr)) out.hrTargetBpm = Math.round(hr);
  return out;
}

export function serializeWorkoutBodyDraft(
  draft: WorkoutBodyDraft
): { ok: true; body: { workBlocks: Record<string, unknown>[] } } | { ok: false; error: string } {
  const workBlocks: Record<string, unknown>[] = [];
  for (const block of draft.workBlocks) {
    const segments: Record<string, unknown>[] = [];
    for (const seg of block.segments) {
      const serialized = serializeSegment(seg);
      if (!serialized) {
        return { ok: false, error: "Each segment needs a title and duration." };
      }
      segments.push(serialized);
    }
    const repeatCount = Math.max(1, Math.floor(Number(block.repeatCount) || 1));
    workBlocks.push({
      title: block.title.trim() || segments[0]!.title,
      segments,
      repeatCount,
    });
  }
  if (workBlocks.length === 0) {
    return { ok: false, error: "Add at least one work block." };
  }
  return { ok: true, body: { workBlocks } };
}