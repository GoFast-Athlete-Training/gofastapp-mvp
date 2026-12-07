import type { ClubActivationOrigin, club_activations } from "@prisma/client";
import { parseLinkedClubs, type LinkedClubSnap } from "@/lib/activations/linked-clubs";
import { activationShareUrl } from "@/lib/activations/brand-engage";
export { placeDayLabel } from "@/lib/activations/types";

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
