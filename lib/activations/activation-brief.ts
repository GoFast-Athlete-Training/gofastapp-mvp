export type ActivationBriefFields = {
  tagline: string | null;
  positioning: string | null;
  participantExperience: string | null;
  targetAudience: string | null;
  estimatedParticipants: number | null;
  stakeholderEngagementSummary: string | null;
  participationAsk: string | null;
};

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v : null;
}

function asOptionalInt(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim()) {
    const n = parseInt(value.trim(), 10);
    if (Number.isInteger(n) && n >= 0) return n;
  }
  return null;
}

export function parseActivationBriefFromBody(
  body: Record<string, unknown>,
): ActivationBriefFields {
  const estimated =
    asOptionalInt(body.estimatedParticipants) === undefined
      ? null
      : asOptionalInt(body.estimatedParticipants) ?? null;
  const stakeholderEngagementSummary =
    asString(body.stakeholderEngagementSummary) ?? asString(body.brandOpportunity);
  return {
    tagline: asString(body.tagline),
    positioning: asString(body.positioning),
    participantExperience: asString(body.participantExperience),
    targetAudience: asString(body.targetAudience),
    estimatedParticipants: estimated,
    stakeholderEngagementSummary,
    participationAsk: asString(body.participationAsk),
  };
}

export function composePublicDescriptionFallback(input: {
  tagline: string | null;
  positioning: string | null;
  participantExperience: string | null;
  description: string | null;
}): string | null {
  const parts = [
    input.tagline,
    input.positioning,
    input.participantExperience,
    input.description,
  ]
    .map((p) => p?.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join("\n\n");
}

export function briefFieldsToPrismaData(
  brief: ActivationBriefFields,
): Record<string, string | number | null> {
  return {
    tagline: brief.tagline,
    positioning: brief.positioning,
    participantExperience: brief.participantExperience,
    targetAudience: brief.targetAudience,
    estimatedParticipants: brief.estimatedParticipants,
    stakeholderEngagementSummary: brief.stakeholderEngagementSummary,
    participationAsk: brief.participationAsk,
  };
}