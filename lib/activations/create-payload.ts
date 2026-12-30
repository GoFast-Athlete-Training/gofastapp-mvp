import {
  composePublicDescriptionFallback,
  parseActivationBriefFromBody,
  type ActivationBriefFields,
} from "@/lib/activations/activation-brief";
import { parseCivilDay, dayFromIsoOrCivil } from "@/lib/activations/civil-day";
import type { ClubParticipantSnap } from "@/lib/activations/participation";
import { athleteCityToSlug, inferRegionSlugFromCitySlug } from "@/lib/region-slug";
import { normalizeCityState } from "@/lib/utils/parseAddress";
import type { ActivationHostMode } from "@prisma/client";

export type ParsedActivationCreate = {
  name: string;
  concept: string | null;
  publicDescription: string | null;
  description: string;
  brief: ActivationBriefFields;
  posterUrl: string | null;
  proposedDay: string | null;
  localStartTime: string | null;
  venueAddress: string | null;
  city: string | null;
  state: string | null;
  regionSlug: string | null;
  hostMode: ActivationHostMode;
  hostStoreName: string | null;
  raceRegistryId: string | null;
  snapRaceName: string | null;
  invitedClubs: ClubParticipantSnap[];
  leadSponsorName: string | null;
  leadSponsorBrandId: string | null;
};

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v : null;
}

const LOCAL_TIME = /^(?:(?:[01]?\d|2[0-3]):[0-5]\d|(?:1[0-2]|0?[1-9]):[0-5]\d\s?(?:AM|PM))$/i;

export function parseLocalStartTime(raw: unknown): string | null {
  const v = asString(raw);
  if (!v) return null;
  if (v.length > 20) return null;
  if (!LOCAL_TIME.test(v)) return null;
  return v.toUpperCase().includes("M") ? v.replace(/\s+/g, " ").trim() : v;
}

export function parseHostMode(raw: unknown): ActivationHostMode {
  const v = asString(raw)?.toUpperCase();
  if (v === "HOST_AT_STORE" || v === "SEEKING_STORE") return v;
  return "UNSET";
}

export function parseInvitedClubs(raw: unknown): ClubParticipantSnap[] {
  if (!Array.isArray(raw)) return [];
  const out: ClubParticipantSnap[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = asString(rec.name);
    const runClubId = asString(rec.runClubId) ?? asString(rec.clubId);
    if (!name || !runClubId) continue;
    if (seen.has(runClubId)) continue;
    seen.add(runClubId);
    out.push({
      name,
      runClubId,
      claimedAt: null,
    });
  }
  return out;
}

function parseHttpUrl(raw: unknown): string | null {
  const v = asString(raw);
  if (!v) return null;
  if (v.length > 2000) return null;
  try {
    const url = new URL(v);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return v;
  } catch {
    return null;
  }
}

export function parseActivationCreateBody(
  body: Record<string, unknown>,
): { ok: true; data: ParsedActivationCreate } | { ok: false; error: string } {
  const name = asString(body.name);
  if (!name) {
    return { ok: false, error: "name is required" };
  }

  const brief = parseActivationBriefFromBody(body);
  const concept = asString(body.concept) ?? brief.positioning;
  const publicDescription =
    asString(body.publicDescription) ??
    composePublicDescriptionFallback({
      tagline: brief.tagline,
      positioning: brief.positioning,
      participantExperience: brief.participantExperience,
      description: asString(body.description),
    });
  const legacyDescription = asString(body.description);
  const description =
    legacyDescription || publicDescription || concept || brief.tagline || name;

  const hostMode = parseHostMode(body.hostMode);
  let hostStoreName = asString(body.hostStoreName);
  if (hostMode !== "HOST_AT_STORE") {
    hostStoreName = hostMode === "SEEKING_STORE" ? null : hostStoreName;
  }

  return {
    ok: true,
    data: {
      name,
      concept,
      publicDescription,
      description,
      brief,
      posterUrl: parseHttpUrl(body.posterUrl),
      proposedDay: parseCivilDay(body.proposedDay) ?? dayFromIsoOrCivil(body.proposedDate),
      localStartTime: parseLocalStartTime(body.localStartTime),
      venueAddress: asString(body.venueAddress),
      ...(() => {
        const norm = normalizeCityState(asString(body.city), asString(body.state));
        const city = norm.city;
        const state = norm.state;
        const regionSlug =
          asString(body.regionSlug) ??
          inferRegionSlugFromCitySlug(athleteCityToSlug(city, state));
        return { city, state, regionSlug };
      })(),
      hostMode,
      hostStoreName,
      raceRegistryId: asString(body.raceRegistryId),
      snapRaceName: asString(body.snapRaceName),
      invitedClubs: parseInvitedClubs(body.invitedClubs),
      leadSponsorName: asString(body.leadSponsorName),
      leadSponsorBrandId: asString(body.leadSponsorBrandId),
    },
  };
}
