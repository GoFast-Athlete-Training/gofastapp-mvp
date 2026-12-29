"use client";

import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import {
  BODY_INTENSITIES,
  emptySegment,
  emptyWorkBlock,
  formatDurationLabel,
  type SegmentDraft,
  type WorkBlockDraft,
  type WorkoutBodyDraft,
} from "@/lib/training/workout-body-editor";

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return list;
  }
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

function SegmentFields({
  segment,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  segment: SegmentDraft;
  onChange: (next: SegmentDraft) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const set = (patch: Partial<SegmentDraft>) => onChange({ ...segment, ...patch });
  return (
    <div className="border border-gray-100 rounded-lg p-3 bg-gray-50/50">
      <div className="flex items-center justify-end gap-1 mb-2">
        <button
          type="button"
          disabled={!canMoveUp}
          onClick={onMoveUp}
          className="p-1 rounded text-gray-600 hover:bg-gray-200 disabled:opacity-30"
          aria-label="Move segment up"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={!canMoveDown}
          onClick={onMoveDown}
          className="p-1 rounded text-gray-600 hover:bg-gray-200 disabled:opacity-30"
          aria-label="Move segment down"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="p-1 rounded text-red-600 hover:bg-red-50"
          aria-label="Remove segment"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <label className="sm:col-span-2">
          <span className="text-xs text-gray-500">Name</span>
          <input
            className="w-full border rounded px-2 py-1.5 text-sm"
            value={segment.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        <label className="hidden">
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
          <span className="text-xs text-gray-500">Duration</span>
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
          <span className="text-xs text-gray-500">Pace (e.g. 6:45 or 8:00–8:30)</span>
          <input
            className="w-full border rounded px-2 py-1.5 text-sm"
            value={segment.paceBandDisplay}
            onChange={(e) => set({ paceBandDisplay: e.target.value })}
          />
        </label>
        <label>
          <span className="text-xs text-gray-500">HR (optional)</span>
          <input
            className="w-full border rounded px-2 py-1.5 text-sm"
            inputMode="numeric"
            value={segment.hrTargetBpm}
            onChange={(e) => set({ hrTargetBpm: e.target.value })}
          />
        </label>
        {formatDurationLabel(segment) ? (
          <p className="text-xs text-gray-600 sm:col-span-4">
            Show: {formatDurationLabel(segment)}
            {segment.paceBandDisplay.trim() ? ` · ${segment.paceBandDisplay.trim()}` : ""}
          </p>
        ) : null}
      </div>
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
  const setBlocks = (workBlocks: WorkBlockDraft[]) => onChange({ workBlocks });

  const setBlock = (index: number, next: WorkBlockDraft) => {
    setBlocks(draft.workBlocks.map((b, i) => (i === index ? next : b)));
  };

  return (
    <div className="space-y-4">
      {draft.workBlocks.map((block, bi) => (
        <div key={bi} className="border border-gray-200 rounded-lg p-4 bg-white">
          <div className="flex flex-wrap gap-3 items-center mb-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={bi === 0}
                onClick={() => setBlocks(moveItem(draft.workBlocks, bi, bi - 1))}
                className="p-1 rounded text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                aria-label="Move block up"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={bi >= draft.workBlocks.length - 1}
                onClick={() => setBlocks(moveItem(draft.workBlocks, bi, bi + 1))}
                className="p-1 rounded text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                aria-label="Move block down"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
              {draft.workBlocks.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setBlocks(draft.workBlocks.filter((_, i) => i !== bi))}
                  className="p-1 rounded text-red-600 hover:bg-red-50"
                  aria-label="Remove block"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              ) : null}
            </div>
            <label className="flex-1 min-w-[12rem]">
              <span className="text-xs text-gray-500">Block label (not saved workout title)</span>
              <input
                className="w-full border rounded px-2 py-1.5 text-sm font-medium uppercase tracking-wide"
                value={block.title}
                onChange={(e) => setBlock(bi, { ...block, title: e.target.value })}
              />
            </label>
            {Number(block.repeatCount) > 1 ? (
              <div className="flex items-center gap-2 pb-1">
                <span className="text-sm font-semibold text-gray-900">REPEAT</span>
                <span className="text-sm text-gray-600">×</span>
                <input
                  className="w-16 border rounded px-2 py-1.5 text-sm text-center font-medium"
                  value={block.repeatCount}
                  onChange={(e) => setBlock(bi, { ...block, repeatCount: e.target.value })}
                  aria-label="Repeat count"
                />
              </div>
            ) : (
              <label className="w-28">
                <span className="text-xs text-gray-500">Repeat</span>
                <input
                  className="w-full border rounded px-2 py-1.5 text-sm"
                  value={block.repeatCount}
                  onChange={(e) => setBlock(bi, { ...block, repeatCount: e.target.value })}
                />
              </label>
            )}
          </div>
          <div className="space-y-2">
            {block.segments.map((seg, si) => (
              <SegmentFields
                key={si}
                segment={seg}
                canMoveUp={si > 0}
                canMoveDown={si < block.segments.length - 1}
                onMoveUp={() => {
                  const segments = moveItem(block.segments, si, si - 1);
                  setBlock(bi, { ...block, segments });
                }}
                onMoveDown={() => {
                  const segments = moveItem(block.segments, si, si + 1);
                  setBlock(bi, { ...block, segments });
                }}
                onRemove={() => {
                  if (block.segments.length <= 1) return;
                  setBlock(bi, {
                    ...block,
                    segments: block.segments.filter((_, j) => j !== si),
                  });
                }}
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
        onClick={() => onChange({ workBlocks: [...draft.workBlocks, emptyWorkBlock()] })}
      >
        + Add work block
      </button>
    </div>
  );
}