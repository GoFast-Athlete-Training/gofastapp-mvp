"use client";

import {
  BODY_INTENSITIES,
  emptySegment,
  emptyWorkBlock,
  formatDurationLabel,
  type SegmentDraft,
  type WorkBlockDraft,
  type WorkoutBodyDraft,
} from "@/lib/training/workout-body-editor";

function SegmentFields({
  segment,
  onChange,
}: {
  segment: SegmentDraft;
  onChange: (next: SegmentDraft) => void;
}) {
  const set = (patch: Partial<SegmentDraft>) => onChange({ ...segment, ...patch });
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 border border-gray-100 rounded-lg p-3 bg-gray-50/50">
      <label className="sm:col-span-2">
        <span className="text-xs text-gray-500">Segment title</span>
        <input
          className="w-full border rounded px-2 py-1.5 text-sm"
          value={segment.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </label>
      <label>
        <span className="text-xs text-gray-500">Intensity</span>
        <select
          className="w-full border rounded px-2 py-1.5 text-sm"
          value={segment.intensity}
          onChange={(e) => set({ intensity: e.target.value as SegmentDraft["intensity"] })}
        >
          {BODY_INTENSITIES.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-xs text-gray-500">Duration type</span>
        <select
          className="w-full border rounded px-2 py-1.5 text-sm"
          value={segment.durationType}
          onChange={(e) =>
            set({ durationType: e.target.value === "TIME" ? "TIME" : "DISTANCE" })
          }
        >
          <option value="DISTANCE">Distance</option>
          <option value="TIME">Time (minutes)</option>
        </select>
      </label>
      <label>
        <span className="text-xs text-gray-500">
          {segment.durationType === "TIME" ? "Minutes" : "Value"}
        </span>
        <input
          className="w-full border rounded px-2 py-1.5 text-sm"
          value={segment.durationValue}
          onChange={(e) => set({ durationValue: e.target.value })}
        />
      </label>
      {segment.durationType === "DISTANCE" ? (
        <label>
          <span className="text-xs text-gray-500">Unit</span>
          <select
            className="w-full border rounded px-2 py-1.5 text-sm"
            value={segment.distanceUnit}
            onChange={(e) =>
              set({ distanceUnit: e.target.value === "meters" ? "meters" : "miles" })
            }
          >
            <option value="miles">miles</option>
            <option value="meters">meters</option>
          </select>
        </label>
      ) : null}
      <label className="sm:col-span-2">
        <span className="text-xs text-gray-500">Pace band (e.g. 8:00–8:30)</span>
        <input
          className="w-full border rounded px-2 py-1.5 text-sm"
          value={segment.paceBandDisplay}
          onChange={(e) => set({ paceBandDisplay: e.target.value })}
        />
      </label>
      {formatDurationLabel(segment) ? (
        <p className="text-xs text-gray-600 sm:col-span-4">
          Show: {formatDurationLabel(segment)}
          {segment.paceBandDisplay.trim() ? ` · ${segment.paceBandDisplay.trim()}` : ""}
        </p>
      ) : null}
    </div>
  );
}

export function WorkoutBodyEditor({
  draft,
  onChange,
}: {
  draft: WorkoutBodyDraft;
  onChange: (next: WorkoutBodyDraft) => void;
}) {
  const setBlock = (index: number, next: WorkBlockDraft) => {
    const workBlocks = draft.workBlocks.map((b, i) => (i === index ? next : b));
    onChange({ workBlocks });
  };

  return (
    <div className="space-y-4">
      {draft.workBlocks.map((block, bi) => (
        <div key={bi} className="border border-gray-200 rounded-lg p-4 bg-white">
          <div className="flex flex-wrap gap-3 items-end mb-3">
            <label className="flex-1 min-w-[12rem]">
              <span className="text-xs text-gray-500">Work block title</span>
              <input
                className="w-full border rounded px-2 py-1.5 text-sm font-medium"
                value={block.title}
                onChange={(e) => setBlock(bi, { ...block, title: e.target.value })}
              />
            </label>
            <label className="w-28">
              <span className="text-xs text-gray-500">Repeat count</span>
              <input
                className="w-full border rounded px-2 py-1.5 text-sm"
                value={block.repeatCount}
                onChange={(e) => setBlock(bi, { ...block, repeatCount: e.target.value })}
              />
            </label>
            {Number(block.repeatCount) > 1 ? (
              <span className="text-sm text-gray-600 pb-2">× {block.repeatCount}</span>
            ) : null}
          </div>
          <div className="space-y-2">
            {block.segments.map((seg, si) => (
              <SegmentFields
                key={si}
                segment={seg}
                onChange={(next) => {
                  const segments = block.segments.map((s, j) => (j === si ? next : s));
                  setBlock(bi, { ...block, segments });
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="mt-2 text-sm text-orange-700"
            onClick={() =>
              setBlock(bi, {
                ...block,
                segments: [...block.segments, emptySegment()],
              })
            }
          >
            + Add segment
          </button>
        </div>
      ))}
      <button
        type="button"
        className="text-sm text-orange-700"
        onClick={() =>
          onChange({ workBlocks: [...draft.workBlocks, emptyWorkBlock()] })
        }
      >
        + Add work block
      </button>
    </div>
  );
}