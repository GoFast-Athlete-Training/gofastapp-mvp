import {
  parseParticipatingBrands,
  parseParticipatingClubs,
  type BrandParticipantSnap,
  type ClubParticipantSnap,
} from "@/lib/activations/participation";
import type {
  ActivationHostMode,
  RunHuddleAuthorshipBoundary,
  RunHuddleAuthorType,
  RunHuddleLifecycle,
  RunHuddleVisibility,
  runhuddle_activations,
} from "@prisma/client";
import { parseLinkedClubs, type LinkedClubSnap } from "@/lib/activations/linked-clubs";
import { activationShareUrl } from "@/lib/activations/share-url";
import { getPublicRacePageUrl } from "@/lib/public-race-url";
export { placeDayLabel } from "@/lib/activations/types";

export const runhuddleRaceRelationInclude = {
  race_registry: { select: { slug: true, name: true } },
} as const;

export type RunhuddleActivationRow = runhuddle_activations & {
  race_registry?: { slug: string | null; name: string } | null;
};

export type OpportunityDto = {
  id: string;
  slug: string;
  name: string;
  /** Stakeholder-facing copy (same as DB concept). */
  concept: string;
  /** Legacy JSON key — stakeholder browse cards still read `description`. */
  description: string;
  publicDescription: string | null;
  posterUrl: string | null;
  tagline: string | null;
  positioning: string | null;
  participantExperience: string | null;
  targetAudience: string | null;
  estimatedParticipants: number | null;
  stakeholderEngagementSummary: string | null;
  /** @deprecated Use stakeholderEngagementSummary */
  brandOpportunity: string | null;
  participationAsk: string | null;
  proposedDay: string | null;
  localStartTime: string | null;
  venueAddress: string | null;
  city: string | null;
  state: string | null;
  regionSlug: string | null;
  hostMode: ActivationHostMode;
  hostStoreName: string | null;
  visibility: RunHuddleVisibility;
  lifecycle: RunHuddleLifecycle;
  authorType: RunHuddleAuthorType;
  authorId: string | null;
  authorshipBoundary: RunHuddleAuthorshipBoundary;
  snapRaceName: string | null;
  raceRegistryId: string | null;
  raceSlug: string | null;
  racePath: string | null;
  coordinatorName: string | null;
  coordinatorRunClubId: string | null;
  estimatedRunMileage: number | null;
  leadSponsorName: string | null;
  leadSponsorBrandId: string | null;
  participatingBrands: BrandParticipantSnap[];
  participatingClubs: ClubParticipantSnap[];
  linkedClubs: LinkedClubSnap[];
  gsmActivationId: string | null;
  createdByBrandUserId: string | null;
  imprintedAt: string;
  /** Athlete-facing URL — only live when visibility is published. */
  publicShareUrl: string | null;
  shareUrl: string;
};

/** Published athlete/public — audience copy only; no BD participationAsk. */
export type PublicOpportunityDto = Omit<OpportunityDto, "participationAsk" | "concept">;

function raceHydration(row: RunhuddleActivationRow) {
  const raceSlug = row.race_registry?.slug?.trim() ?? null;
  return {
    raceRegistryId: row.raceRegistryId,
    snapRaceName: row.snapRaceName?.trim() || row.race_registry?.name?.trim() || null,
    raceSlug,
    racePath: getPublicRacePageUrl(raceSlug),
  };
}

export function serializePublicOpportunity(row: RunhuddleActivationRow): PublicOpportunityDto {
  const full = serializeOpportunity(row);
  const publicCopy =
    full.publicDescription?.trim() || full.name.trim();
  const { concept: _concept, participationAsk: _ask, ...rest } = full;
  return {
    ...rest,
    description: publicCopy,
    publicDescription: full.publicDescription?.trim() || null,
  };
}

/** Brand choose-options — stakeholder copy (concept), not athlete publicDescription. */
export function serializeStakeholderOpportunity(row: RunhuddleActivationRow): Omit<OpportunityDto, "participationAsk"> {
  const full = serializeOpportunity(row);
  const { participationAsk: _ask, ...rest } = full;
  const stakeholderEngagementSummary = row.stakeholderEngagementSummary?.trim();
  return {
    ...rest,
    description: stakeholderEngagementSummary || rest.description,
  };
}

export function serializeOpportunity(row: RunhuddleActivationRow): OpportunityDto {
  const concept = row.concept.trim() || row.name.trim();
  const stakeholderEngagementSummary = row.stakeholderEngagementSummary;
  const race = raceHydration(row);
  const description = stakeholderEngagementSummary?.trim() || concept;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    concept,
    description,
    publicDescription: row.publicDescription,
    posterUrl: row.posterUrl,
    tagline: row.tagline,
    positioning: row.positioning,
    participantExperience: row.participantExperience,
    targetAudience: row.targetAudience,
    estimatedParticipants: row.estimatedParticipants,
    stakeholderEngagementSummary,
    brandOpportunity: stakeholderEngagementSummary,
    participationAsk: row.participationAsk,
    proposedDay: row.proposedDay,
    localStartTime: row.localStartTime,
    venueAddress: row.venueAddress,
    city: row.city,
    state: row.state,
    regionSlug: row.regionSlug,
    hostMode: row.hostMode,
    hostStoreName: row.hostStoreName,
    visibility: row.visibility,
    lifecycle: row.lifecycle,
    authorType: row.authorType,
    authorId: row.authorId,
    authorshipBoundary: row.authorshipBoundary,
    snapRaceName: race.snapRaceName,
    raceRegistryId: race.raceRegistryId,
    raceSlug: race.raceSlug,
    racePath: race.racePath,
    coordinatorName: row.coordinatorName,
    coordinatorRunClubId: row.coordinatorRunClubId,
    estimatedRunMileage: row.estimatedRunMileage,
    leadSponsorName: row.leadSponsorName,
    leadSponsorBrandId: row.leadSponsorBrandId,
    participatingBrands: parseParticipatingBrands(row.participatingBrands),
    participatingClubs: parseParticipatingClubs(row.participatingClubs),
    linkedClubs: parseLinkedClubs(row.linkedClubs),
    gsmActivationId: row.gsmActivationId,
    createdByBrandUserId: row.createdByBrandUserId,
    imprintedAt: row.imprintedAt.toISOString(),
    publicShareUrl: row.visibility === "published" ? activationShareUrl(row.slug) : null,
    shareUrl: activationShareUrl(row.slug),
  };
}

export function placeLabel(row: { city: string | null; state: string | null }): string {
  return [row.city, row.state].filter(Boolean).join(", ") || "Location TBD";
}