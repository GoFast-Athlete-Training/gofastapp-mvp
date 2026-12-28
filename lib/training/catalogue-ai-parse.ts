/**
 * Staff-style catalogue AI parse — title + named workoutBody steps.
 */

import {
  normalizeTrainingIntentArray,
  parseTrainingIntentFromCell,
} from "@/lib/training/catalogue-training-intents";
import { CATALOGUE_AI_SYSTEM_PROMPT } from "@/lib/training/catalogue-ai-prompt";

export function sanitizeCatalogueDescriptionInput(raw: string): string {
  return raw
    .replace(/\uFEFF/g, "")
    .replace(/\u2028/g, "\n")
    .replace(/\u2029/g, "\n")
    .replace(/\r\n/g, "\n")
    .trim();
}

export function extractFirstJsonObject(text: string): string {
  const trimmed = text.replace(/^```(?:json)?\s*\n?|\n?```$/gim, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1).trim();
  return trimmed;
}

export function normalizeCatalogueAiFields(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const f: Record<string, unknown> = { ...raw };
  if (typeof f.title !== "string" || !f.title.trim()) {
    if (typeof f.name === "string" && f.name.trim()) f.title = f.name.trim();
  }
  delete f.name;
  delete f.slug;
  delete f.id;
  delete f.paceAnchor;
  delete f.intendedHeartRateZone;
  delete f.intendedHRBpmLow;
  delete f.intendedHRBpmHigh;

  const wt = typeof f.workoutType === "string" ? f.workoutType : "";
  if (wt === "SpeedDuration") f.workoutType = "Tempo";

  const purposeRaw = f.purpose;
  delete f.purpose;
  if (typeof purposeRaw === "string" && purposeRaw.trim()) {
    f.trainingIntent = normalizeTrainingIntentArray([purposeRaw.trim()]);
  }

  const ti = f.trainingIntent;
  if (ti != null && ti !== "") {
    if (Array.isArray(ti)) {
      const cleaned = normalizeTrainingIntentArray(ti.map(String));
      f.trainingIntent = cleaned.length ? cleaned : [];
    } else if (typeof ti === "string") {
      f.trainingIntent = parseTrainingIntentFromCell(ti);
    } else {
      delete f.trainingIntent;
    }
  } else {
    delete f.trainingIntent;
  }

  return f;
}

function resolveCatalogueAiModel(): string {
  const explicitCatalogue = process.env.OPENAI_CATALOGUE_AI_MODEL?.trim();
  const globalModel = process.env.OPENAI_MODEL?.trim();
  const globalLower = (globalModel ?? "").toLowerCase();
  const globalIsReasoning =
    globalLower.startsWith("gpt-5") ||
    globalLower.startsWith("gpt-oss") ||
    globalLower.startsWith("o1") ||
    globalLower.startsWith("o3");

  return (
    explicitCatalogue ||
    (globalModel && !globalIsReasoning ? globalModel : "") ||
    "gpt-4o-mini"
  ).trim();
}

export async function parseCatalogueDescriptionWithAi(
  description: string,
  options?: { forceWorkoutType?: "Tempo" | "Intervals" }
): Promise<Record<string, unknown>> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  const sanitized = sanitizeCatalogueDescriptionInput(description);
  if (!sanitized) {
    throw new Error("description is required");
  }

  const modelId = resolveCatalogueAiModel();
  const lower = modelId.toLowerCase();
  const omitTemperature =
    lower.startsWith("gpt-5") ||
    lower.startsWith("gpt-oss") ||
    lower.startsWith("o1") ||
    lower.startsWith("o3");

  const userContent =
    options?.forceWorkoutType != null
      ? `Force workoutType to "${options.forceWorkoutType}" for this athlete quality picker step.\n\n${sanitized}`
      : sanitized;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: "system", content: CATALOGUE_AI_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      ...(omitTemperature ? {} : { temperature: 0.2 }),
      ...(!omitTemperature ? { response_format: { type: "json_object" } } : {}),
      max_completion_tokens: 4096,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error("parseCatalogueDescriptionWithAi OpenAI HTTP", res.status, errText.slice(0, 500));
    throw new Error("AI parse failed — try again or shorten the paste.");
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) throw new Error("Empty OpenAI response");

  const jsonStr = extractFirstJsonObject(raw);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    throw new Error("Model response was not valid JSON — try again or shorten the paste.");
  }

  const fields = normalizeCatalogueAiFields(parsed);
  if (options?.forceWorkoutType) {
    fields.workoutType = options.forceWorkoutType;
  }

  return fields;
}
