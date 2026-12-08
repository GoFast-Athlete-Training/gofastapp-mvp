import { describe, expect, it } from "vitest";
import { claimBrandOnActivation, parseParticipatingBrands } from "@/lib/activations/participation";

describe("claimBrandOnActivation", () => {
  it("appends brand with name and FK", () => {
    const result = claimBrandOnActivation({
      leadSponsorName: null,
      leadSponsorBrandId: null,
      participatingBrands: [],
      companyId: "co_1",
      brandUserId: "bu_1",
      displayName: "Brooks",
      role: "supporting",
    });
    const brands = parseParticipatingBrands(result.participatingBrands);
    expect(brands).toHaveLength(1);
    expect(brands[0]?.name).toBe("Brooks");
    expect(brands[0]?.brandCompanyId).toBe("co_1");
    expect(result.leadSponsorName).toBe("Brooks");
    expect(result.leadSponsorBrandId).toBe("co_1");
  });
});
