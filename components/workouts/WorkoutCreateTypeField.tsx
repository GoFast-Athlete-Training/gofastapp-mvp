"use client";

const TYPE_OPTIONS = ["Easy", "Tempo", "Intervals", "LongRun"] as const;

type Props = {
  workoutType: string;
  onWorkoutTypeChange: (wt: string) => void;
  className?: string;
};

export default function WorkoutCreateTypeField({
  workoutType,
  onWorkoutTypeChange,
  className = "",
}: Props) {
  return (
    <div className={`mb-3 max-w-xs ${className}`.trim()}>
      <label className="block text-sm font-medium text-gray-700 mb-1">Workout type</label>
      <select
        value={workoutType}
        onChange={(e) => onWorkoutTypeChange(e.target.value)}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500"
      >
        {TYPE_OPTIONS.map((t) => (
          <option key={t} value={t}>
            {t === "LongRun" ? "Long run" : t}
          </option>
        ))}
      </select>
    </div>
  );
}