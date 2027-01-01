import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseActivationCreateBody,
  parseHostMode,
  parseInvitedClubs,
  parseLocalStartTime,
} from "./create-payload";
import { parseParticipatingBrands, stampBrandAsCreator } from "./participation";

describe("parseLocalStartTime", () => {
  it("accepts 24h and 12h local clocks", () => {
    assert.equal(parseLocalStartTime("09:00"), "09:00");
    assert.equal(parseLocalStartTime("9:00 AM"), "9:00 AM");
    assert.equal(parseLocalStartTime("not a time"), null);
  });
});

describe("parseHostMode", () => {
  it("maps known modes", () => {
    assert.equal(parseHostMode("HOST_AT_STORE"), "HOST_AT_STORE");
    assert.equal(parseHostMode("SEEKING_STORE"), "SEEKING_STORE");
    assert.equal(parseHostMode("nope"), "UNSET");
  });
});

describe("parseInvitedClubs", () => {
  it("keeps name + runClubId without a claim stamp", () => {
    const clubs = parseInvitedClubs([
      { runClubId: "c1", name: "DC Front Runners" },
      { runClubId: "c1", name: "dup" },
    ]);
    assert.deepEqual(clubs, [{ name: "DC Front Runners", runClubId: "c1", claimedAt: null }]);
  });
});

describe("parseActivationCreateBody", () => {
  it("requires a name", () => {
    assert.deepEqual(parseActivationCreateBody({}), { ok: false, error: "name is required" });
  });

  it("maps concept and legacy description to concept", () => {
    const parsed = parseActivationCreateBody({
      name: "Saturday shakeout",
      concept: "Meet the neighborhood at the store.",
      publicDescription: "Easy 4 miles, then coffee.",
      proposedDay: "2026-12-12",
      localStartTime: "08:30",
      venueAddress: "123 Main St",
      city: "Austin",
      state: "TX",
      hostMode: "HOST_AT_STORE",
      hostStoreName: "Hoka Austin",
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.data.concept, "Meet the neighborhood at the store.");
    assert.equal(parsed.data.publicDescription, "Easy 4 miles, then coffee.");
    assert.equal(parsed.data.proposedDay, "2026-12-12");
    assert.equal(parsed.data.hostMode, "HOST_AT_STORE");
  });

  it("accepts legacy description key as concept", () => {
    const parsed = parseActivationCreateBody({
      name: "Shakeout",
      description: "Proposal copy",
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.data.concept, "Proposal copy");
  });
});

describe("stampBrandAsCreator", () => {
  it("stamps lead and store when hosting at the store", () => {
    const result = stampBrandAsCreator({
      companyId: "co_1",
      brandUserId: "bu_1",
      displayName: "Hoka",
      hostMode: "HOST_AT_STORE",
    });
    const brands = parseParticipatingBrands(result.participatingBrands);
    assert.deepEqual(
      brands.map((b) => b.role),
      ["lead", "store"],
    );
    assert.equal(result.leadSponsorBrandId, "co_1");
  });
});