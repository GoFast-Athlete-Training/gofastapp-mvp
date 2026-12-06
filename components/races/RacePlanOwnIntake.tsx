"use client";

import { useCallback, useState } from "react";
import { Clipboard, Download, FileText, Loader2, Upload } from "lucide-react";
import IntakeModePicker, { type IntakeMode } from "@/components/runmanage/intake/IntakeModePicker";
import api from "@/lib/api";
import { racePlanMileCsvTemplate } from "@/lib/races/race-plan-csv";
import {
  RACE_PLAN_BLOCK_EXAMPLE,
  RACE_PLAN_BLOCK_FORMAT_BULLETS,
  racePlanFormatPromptForExternalLlm,
} from "@/lib/races/race-plan-paste-contract";
import type { RacePlanDocument } from "@/lib/races/race-plan-types";

const RACE_INTAKE_DESCRIPTIONS: Partial<Record<IntakeMode, string>> = {
  manual: "Add mile-range blocks and pace bands yourself.",
  paste: "Coach plan or BLOCK text from you or another chat.",
  csv: "Download our template → fill it → upload it back.",
};

const RACE_INTAKE_LABELS: Partial<Record<IntakeMode, string>> = {
  paste: "Paste in",
};

type Props = {
  intakeMode: IntakeMode | null;
  onIntakeModeChange: (mode: IntakeMode | null) => void;
  onPlanLoaded: (plan: RacePlanDocument) => void;
  onStartManual: () => void;
};

function formatImportError(message: string): string {
  if (/parse/i.test(message)) {
    return "That text doesn't match the BLOCK format above. Open the example or copy the format for an external LLM.";
  }
  return message;
}

export function RacePlanOwnIntake({
  intakeMode,
  onIntakeModeChange,
  onPlanLoaded,
  onStartManual,
}: Props) {
  const [sourceText, setSourceText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [csvApplied, setCsvApplied] = useState(false);
  const [copyHint, setCopyHint] = useState<string | null>(null);

  const importText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setImportError("Add your plan text first.");
        return;
      }
      setImportError(null);
      setImporting(true);
      try {
        const { data } = await api.post<{ planJson: RacePlanDocument }>("races/race-plan/parse", {
          sourceText: trimmed,
        });
        onPlanLoaded(data.planJson);
        setCsvApplied(false);
      } catch (err: unknown) {
        const ax = err as { response?: { data?: { error?: string } } };
        const raw =
          ax.response?.data?.error ??
          (err instanceof Error ? err.message : "Could not load that plan.");
        setImportError(formatImportError(raw));
      } finally {
        setImporting(false);
      }
    },
    [onPlanLoaded]
  );

  const handleCsvFile = useCallback(
    async (file: File) => {
      setImportError(null);
      const text = await file.text();
      setCsvApplied(false);
      await importText(text);
      setCsvApplied(true);
    },
    [importText]
  );

  const copyFormatForLlm = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(racePlanFormatPromptForExternalLlm());
      setCopyHint("Copied — paste into your chat, then bring the BLOCK plan back here.");
    } catch {
      setCopyHint("Could not copy — select the example below instead.");
    }
  }, []);

  return (
    <div className="space-y-4 rounded-xl border border-violet-100 bg-violet-50/40 px-4 py-4">
      <div>
        <h4 className="text-sm font-semibold text-gray-900">My own race plan</h4>
        <p className="mt-1 text-sm text-gray-600">
          Already have a plan? Import it in a fixed format, or add blocks by hand. For how you want to
          run in your own words, use <span className="font-medium">Custom → AI</span> instead.
        </p>
      </div>

      <p className="text-sm font-semibold text-gray-900">How do you want to start?</p>
      <p className="text-xs text-gray-600 -mt-2">
        Manual starts empty. Paste in and CSV load blocks you can edit before saving.
      </p>

      <IntakeModePicker
        mode={intakeMode}
        onChange={(m) => {
          onIntakeModeChange(m);
          setImportError(null);
          setCsvApplied(false);
          if (m === "manual") onStartManual();
        }}
        labels={RACE_INTAKE_LABELS}
        descriptions={RACE_INTAKE_DESCRIPTIONS}
      />

      {intakeMode === "paste" ? (
        <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-800">
            <span className="font-semibold text-violet-900">
              Developing your own plan or asking another LLM?
            </span>{" "}
            Use this BLOCK format so we can load it.
          </p>
          <ul className="list-disc pl-5 text-sm text-gray-700 space-y-1">
            {RACE_PLAN_BLOCK_FORMAT_BULLETS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-violet-800">View example format</summary>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs text-gray-800 whitespace-pre-wrap font-mono">
              {RACE_PLAN_BLOCK_EXAMPLE}
            </pre>
          </details>
          <button
            type="button"
            onClick={() => void copyFormatForLlm()}
            className="inline-flex items-center gap-2 text-sm font-medium text-violet-800 hover:underline"
          >
            <Clipboard className="h-4 w-4" />
            Copy format for AI
          </button>
          {copyHint ? <p className="text-xs text-emerald-800">{copyHint}</p> : null}
          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            rows={8}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-violet-500"
            placeholder="Paste your BLOCK plan here…"
          />
          {importError ? <p className="text-sm text-red-600">{importError}</p> : null}
          <button
            type="button"
            onClick={() => void importText(sourceText)}
            disabled={importing || !sourceText.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {importing ? "Building…" : "Build from paste"}
          </button>
        </div>
      ) : null}

      {intakeMode === "csv" ? (
        <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-800">
            Download the template, fill it in, then upload it here.
          </p>
          <button
            type="button"
            onClick={() => {
              const blob = new Blob([racePlanMileCsvTemplate()], { type: "text/csv" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "race-plan-blocks-template.csv";
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            <Download className="h-4 w-4" />
            Download template
          </button>
          <p className="text-xs text-gray-600">
            Columns: mile_start, mile_end, target_pace, offset (±sec/mi band on watch; default 5), focus.
            Target pace is saved on your plan; Garmin gets the pace band only.
          </p>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-gray-300 p-6 text-sm text-gray-600 hover:border-violet-400">
            <Upload className="h-6 w-6 text-violet-700" />
            Choose CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleCsvFile(f);
                e.target.value = "";
              }}
            />
          </label>
          {importing ? (
            <p className="text-sm text-gray-600 flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : null}
          {importError ? <p className="text-sm text-red-600">{importError}</p> : null}
          {csvApplied ? (
            <p className="text-sm font-medium text-emerald-800">
              Template uploaded — review blocks below.
            </p>
          ) : null}
        </div>
      ) : null}

      {intakeMode === "manual" ? (
        <p className="text-sm text-gray-600">
          Add mile-range blocks below — each becomes a Garmin step on race day.
        </p>
      ) : null}
    </div>
  );
}