import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { serializePublicOpportunity } from "@/lib/activations/serialize";
import type { runhuddle_activations } from "@prisma/client";

function row(partial: Partial<runhuddle_activations>): runhuddle_activations {
  const now = new Date();
  return {
    id: "opp1",
    slug: "nyd-2027",
    name: "NYD Run",
    description: "legacy desc",
    concept: "staff-only concept notes",
    publicDescription: "Public athlete-facing copy",
    posterUrl: "https://example.com/banner.jpg",
    tagline: "Hook",
    positioning: "Why",
    participantExperience: "Experience",
    targetAudience: "Runners",
    estimatedParticipants: 50,
    brandOpportunity: null,
    participationAsk: null,
    proposedDay: "2027-01-01",
    localStartTime: null,
    venueAddress: null,
    city: "Washington",
    state: "DC",
    regionSlug: "dmv",
    hostMode: "UNSET",
    hostStoreName: null,
    visibility: "published",
    lifecycle: "stakeholdershare",
    snapRaceName: null,
    coordinatorName: null,
    coordinatorRunClubId: null,
    estimatedRunMileage: null,
    leadSponsorName: null,
    leadSponsorBrandId: null,
    participatingBrands: [],
    participatingClubs: [],
    linkedClubs: [],
    gsmActivationId: null,
    raceRegistryId: null,
    authorType: "STAFF",
    authorId: null,
    authorshipBoundary: "staffgenerated",
    createdByBrandUserId: null,
    imprintedAt: now,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

describe("serializePublicOpportunity", () => {
  it("omits concept and prefers publicDescription for description", () => {
    const pub = serializePublicOpportunity(row({}));
    assert.equal("concept" in pub, false);
    assert.equal(pub.description, "Public athlete-facing copy");
    assert.equal(pub.publicDescription, "Public athlete-facing copy");
    assert.equal("participationAsk" in pub, false);
    assert.equal(pub.tagline, "Hook");
    assert.equal(pub.positioning, "Why");
  });
});