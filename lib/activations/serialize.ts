import {
  parseParticipatingBrands,
  parseParticipatingClubs,
  type BrandParticipantSnap,
  type ClubParticipantSnap,
} from "@/lib/activations/participation";
import type {
  ActivationCreatedByKind,
  ActivationHostMode,
  BrandActivationOrigin,
  ClubActivationOrigin,
  RunHuddlePhase,
  activation_opportunities,
  brand_activations,
  club_activations,
} from "@prisma/client";
import { parseLinkedClubs, type LinkedClubSnap } from "@/lib/activations/linked-clubs";
import { activationShareUrl } from "@/lib/activations/share-url";
export { placeDayLabel } from "@/lib/activations/types";

export type OpportunityDto = {
  id: string;
  slug: string;
  name: string;
  description: string;
  concept: string | null;
  publicDescription: string | null;
  posterUrl: string | null;
  tagline: string | null;
  positioning: string | null;
  participantExperience: string | null;
  targetAudience: string | null;
  estimatedParticipants: number | null;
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
  phase: RunHuddlePhase;
  status: string;
  snapRaceName: string | null;
  coordinatorName: string | null;
  coordinatorRunClubId: string | null;
  estimatedRunMileage: number | null;
  leadSponsorName: string | null;
  leadSponsorBrandId: string | null;
  participatingBrands: BrandParticipantSnap[];
  participatingClubs: ClubParticipantSnap[];
  linkedClubs: LinkedClubSnap[];
  gsmActivationId: string | null;
  raceRegistryId: string | null;
  seededCityRunId: string | null;
  seededAt: string | null;
  createdByKind: ActivationCreatedByKind;
  createdByBrandId: string | null;
  imprintedAt: string;
  shareUrl: string;
};

export type BrandActivationDto = {
  id: string;
  companyId: string;
  brandUserId: string;
  origin: BrandActivationOrigin;
  opportunityId: string | null;
  slug: string;
  name: string;
  description: string | null;
  proposedDay: string | null;
  city: string | null;
  state: string | null;
  regionSlug: string | null;
  linkedClubs: LinkedClubSnap[];
  shareUrl: string;
  createdAt: string;
};

/** Brand browse + public share — never includes staff-only `concept`. */
export type PublicOpportunityDto = Omit<OpportunityDto, "concept">;

export function serializePublicOpportunity(row: activation_opportunities): PublicOpportunityDto {
  const full = serializeOpportunity(row);
  const publicCopy =
    full.publicDescription?.trim() || full.description?.trim() || full.name.trim();
  const { concept: _concept, ...rest } = full;
  return {
    ...rest,
    description: publicCopy,
    publicDescription: full.publicDescription?.trim() || publicCopy,
  };
}

export function serializeOpportunity(row: activation_opportunities): OpportunityDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    concept: row.concept,
    publicDescription: row.publicDescription,
    posterUrl: row.posterUrl,
    tagline: row.tagline,
    positioning: row.positioning,
    participantExperience: row.participantExperience,
    targetAudience: row.targetAudience,
    estimatedParticipants: row.estimatedParticipants,
    brandOpportunity: row.brandOpportunity,
    participationAsk: row.participationAsk,
    proposedDay: row.proposedDay,
    localStartTime: row.localStartTime,
    venueAddress: row.venueAddress,
    city: row.city,
    state: row.state,
    regionSlug: row.regionSlug,
    hostMode: row.hostMode,
    hostStoreName: row.hostStoreName,
    phase: row.phase,
    status: row.status,
    snapRaceName: row.snapRaceName,
    coordinatorName: row.coordinatorName,
    coordinatorRunClubId: row.coordinatorRunClubId,
    estimatedRunMileage: row.estimatedRunMileage,
    leadSponsorName: row.leadSponsorName,
    leadSponsorBrandId: row.leadSponsorBrandId,
    participatingBrands: parseParticipatingBrands(row.participatingBrands),
    participatingClubs: parseParticipatingClubs(row.participatingClubs),
    linkedClubs: parseLinkedClubs(row.linkedClubs),
    gsmActivationId: row.gsmActivationId,
    raceRegistryId: row.raceRegistryId,
    seededCityRunId: row.seededCityRunId,
    seededAt: row.seededAt?.toISOString() ?? null,
    createdByKind: row.createdByKind,
    createdByBrandId: row.createdByBrandId,
    imprintedAt: row.imprintedAt.toISOString(),
    shareUrl: activationShareUrl(row.slug),
  };
}

export function serializeBrandActivation(row: brand_activations): BrandActivationDto {
  return {
    id: row.id,
    companyId: row.companyId,
    brandUserId: row.brandUserId,
    origin: row.origin,
    opportunityId: row.opportunityId,
    slug: row.slug,
    name: row.name,
    description: row.description,
    proposedDay: row.proposedDay,
    city: row.city,
    state: row.state,
    regionSlug: row.regionSlug,
    linkedClubs: parseLinkedClubs(row.linkedClubs),
    shareUrl: activationShareUrl(row.slug),
    createdAt: row.createdAt.toISOString(),
  };
}

export function placeLabel(row: { city: string | null; state: string | null }): string {
  return [row.city, row.state].filter(Boolean).join(", ") || "Location TBD";
}

export type ClubActivationDto = {
  id: string;
  runClubId: string;
  athleteId: string;
  origin: ClubActivationOrigin;
  opportunityId: string | null;
  slug: string;
  name: string;
  description: string | null;
  proposedDay: string | null;
  city: string | null;
  state: string | null;
  regionSlug: string | null;
  linkedClubs: LinkedClubSnap[];
  shareUrl: string;
  createdAt: string;
};

export function serializeClubActivation(row: club_activations): ClubActivationDto {
  return {
    id: row.id,
    runClubId: row.runClubId,
    athleteId: row.athleteId,
    origin: row.origin,
    opportunityId: row.opportunityId,
    slug: row.slug,
    name: row.name,
    description: row.description,
    proposedDay: row.proposedDay,
    city: row.city,
    state: row.state,
    regionSlug: row.regionSlug,
    linkedClubs: parseLinkedClubs(row.linkedClubs),
    shareUrl: activationShareUrl(row.slug),
    createdAt: row.createdAt.toISOString(),
  };
}
