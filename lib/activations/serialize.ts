import type {
  BrandActivationOrigin,
  ClubActivationOrigin,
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
  proposedDay: string | null;
  city: string | null;
  state: string | null;
  regionSlug: string | null;
  status: string;
  snapRaceName: string | null;
  coordinatorName: string | null;
  estimatedRunMileage: number | null;
  leadSponsorName: string | null;
  gsmActivationId: string | null;
  raceRegistryId: string | null;
  seededCityRunId: string | null;
  seededAt: string | null;
  imprintedAt: string;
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

export function serializeOpportunity(row: activation_opportunities): OpportunityDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    proposedDay: row.proposedDay,
    city: row.city,
    state: row.state,
    regionSlug: row.regionSlug,
    status: row.status,
    snapRaceName: row.snapRaceName,
    coordinatorName: row.coordinatorName,
    estimatedRunMileage: row.estimatedRunMileage,
    leadSponsorName: row.leadSponsorName,
    gsmActivationId: row.gsmActivationId,
    raceRegistryId: row.raceRegistryId,
    seededCityRunId: row.seededCityRunId,
    seededAt: row.seededAt?.toISOString() ?? null,
    imprintedAt: row.imprintedAt.toISOString(),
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
