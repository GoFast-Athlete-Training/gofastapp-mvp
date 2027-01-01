import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  serializeOpportunity,
  serializePublicOpportunity,
  serializeStakeholderOpportunity,
} from "@/lib/activations/serialize";
import type { runhuddle_activations } from "@prisma/client";

function row(partial: Partial<runhuddle_activations>): runhuddle_activations {
  const now = new Date();
  return {
    id: "opp1",
    slug: "nyd-2027",
    name: "NYD Run",
    concept: "Stakeholder-facing proposal copy",
    publicDescription: "Public athlete-facing copy",
    posterUrl: "https://example.com/banner.jpg",
    tagline: "Hook",
    positioning: "Why",
    participantExperience: "Experience",
    targetAudience: "Runners",
    estimatedParticipants: 50,
    stakeholderEngagementSummary: null,
    participationAsk: null,
    proposedDay: "2027-01-01",
    localStartTime: null,
    venueAddress: null,
    city: "DC",
    state: null,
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
  it("uses publicDescription for athlete description and omits concept", () => {
    const pub = serializePublicOpportunity(row({}));
    assert.equal("concept" in pub, false);
    assert.equal(pub.description, "Public athlete-facing copy");
    assert.equal(pub.publicDescription, "Public athlete-facing copy");
    assert.equal("participationAsk" in pub, false);
    assert.equal(pub.tagline, "Hook");
    assert.equal(pub.positioning, "Why");
  });

  it("falls back to name when publicDescription is empty", () => {
    const pub = serializePublicOpportunity(row({ publicDescription: null }));
    assert.equal(pub.description, "NYD Run");
  });
});

describe("serializeStakeholderOpportunity", () => {
  it("exposes concept as description for brand browse", () => {
    const snap = serializeStakeholderOpportunity(row({}));
    assert.equal(snap.concept, "Stakeholder-facing proposal copy");
    assert.equal(snap.description, "Stakeholder-facing proposal copy");
    assert.equal("participationAsk" in snap, false);
  });
});

describe("serializeOpportunity race hydrate", () => {
  it("includes canonical race slug and public path from relation", () => {
    const snap = serializeOpportunity({
      ...row({ raceRegistryId: "race-1" }),
      race_registry: { slug: "credit-union-cherry-blossom", name: "Credit Union Cherry Blossom Ten Mile" },
    });
    assert.equal(snap.raceSlug, "credit-union-cherry-blossom");
    assert.equal(snap.racePath, "https://races.gofastcrushgoals.com/race/credit-union-cherry-blossom");
    assert.equal(snap.snapRaceName, "Credit Union Cherry Blossom Ten Mile");
  });
});