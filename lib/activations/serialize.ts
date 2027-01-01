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
export { placeDayLabel } from "@/lib/activations/types";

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
  createdByBrandUserId: string | null;
  imprintedAt: string;
  /** Athlete-facing URL — only live when visibility is published. */
  publicShareUrl: string | null;
  shareUrl: string;
};

/** Published athlete/public — audience copy only; no BD participationAsk. */
export type PublicOpportunityDto = Omit<OpportunityDto, "participationAsk" | "concept">;

export function serializePublicOpportunity(row: runhuddle_activations): PublicOpportunityDto {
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
export function serializeStakeholderOpportunity(row: runhuddle_activations): Omit<OpportunityDto, "participationAsk"> {
  const full = serializeOpportunity(row);
  const { participationAsk: _ask, ...rest } = full;
  return rest;
}

export function serializeOpportunity(row: runhuddle_activations): OpportunityDto {
  const concept = row.concept.trim() || row.name.trim();
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    concept,
    description: concept,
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
    visibility: row.visibility,
    lifecycle: row.lifecycle,
    authorType: row.authorType,
    authorId: row.authorId,
    authorshipBoundary: row.authorshipBoundary,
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
    createdByBrandUserId: row.createdByBrandUserId,
    imprintedAt: row.imprintedAt.toISOString(),
    publicShareUrl: row.visibility === "published" ? activationShareUrl(row.slug) : null,
    shareUrl: activationShareUrl(row.slug),
  };
}

export function placeLabel(row: { city: string | null; state: string | null }): string {
  return [row.city, row.state].filter(Boolean).join(", ") || "Location TBD";
}