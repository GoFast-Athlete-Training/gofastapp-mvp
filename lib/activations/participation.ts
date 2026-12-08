import type { Prisma } from "@prisma/client";

export type BrandParticipantRole = "lead" | "supporting" | "store";

export type BrandParticipantSnap = {
  name: string;
  brandCompanyId?: string | null;
  role?: BrandParticipantRole | null;
  claimedAt?: string | null;
  brandUserId?: string | null;
};

export type ClubParticipantSnap = {
  name: string;
  runClubId?: string | null;
  claimedAt?: string | null;
  athleteId?: string | null;
};

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t ? t : null;
}

export function parseParticipatingBrands(raw: unknown): BrandParticipantSnap[] {
  if (!Array.isArray(raw)) return [];
  const out: BrandParticipantSnap[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = asTrimmedString(rec.name);
    if (!name) continue;
    const role = asTrimmedString(rec.role);
    const roleNorm =
      role === "lead" || role === "supporting" || role === "store" ? role : null;
    out.push({
      name,
      brandCompanyId: asTrimmedString(rec.brandCompanyId),
      role: roleNorm,
      claimedAt: asTrimmedString(rec.claimedAt),
      brandUserId: asTrimmedString(rec.brandUserId),
    });
  }
  return out;
}

export function parseParticipatingClubs(raw: unknown): ClubParticipantSnap[] {
  if (!Array.isArray(raw)) return [];
  const out: ClubParticipantSnap[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = asTrimmedString(rec.name);
    if (!name) continue;
    out.push({
      name,
      runClubId: asTrimmedString(rec.runClubId),
      claimedAt: asTrimmedString(rec.claimedAt),
      athleteId: asTrimmedString(rec.athleteId),
    });
  }
  return out;
}

export function stampBrandAsCreator(input: {
  companyId: string;
  brandUserId: string;
  displayName: string;
  hostMode: "UNSET" | "HOST_AT_STORE" | "SEEKING_STORE";
}): {
  leadSponsorName: string;
  leadSponsorBrandId: string;
  participatingBrands: Prisma.InputJsonValue;
} {
  const now = new Date().toISOString();
  const brands: BrandParticipantSnap[] = [
    {
      name: input.displayName,
      brandCompanyId: input.companyId,
      role: "lead",
      claimedAt: now,
      brandUserId: input.brandUserId,
    },
  ];
  if (input.hostMode === "HOST_AT_STORE") {
    brands.push({
      name: input.displayName,
      brandCompanyId: input.companyId,
      role: "store",
      claimedAt: now,
      brandUserId: input.brandUserId,
    });
  }
  return {
    leadSponsorName: input.displayName,
    leadSponsorBrandId: input.companyId,
    participatingBrands: brands as unknown as Prisma.InputJsonValue,
  };
}

export function brandParticipates(
  row: {
    leadSponsorBrandId: string | null;
    participatingBrands: unknown;
  },
  brandCompanyId: string,
): boolean {
  if (row.leadSponsorBrandId === brandCompanyId) return true;
  return parseParticipatingBrands(row.participatingBrands).some(
    (p) => p.brandCompanyId === brandCompanyId,
  );
}

export function clubParticipates(
  row: {
    coordinatorRunClubId: string | null;
    participatingClubs: unknown;
  },
  runClubId: string,
): boolean {
  if (row.coordinatorRunClubId === runClubId) return true;
  return parseParticipatingClubs(row.participatingClubs).some((p) => p.runClubId === runClubId);
}

export function claimBrandOnActivation(input: {
  leadSponsorName: string | null;
  leadSponsorBrandId: string | null;
  participatingBrands: unknown;
  companyId: string;
  brandUserId: string;
  displayName: string;
  role?: BrandParticipantRole;
}): {
  leadSponsorName: string | null;
  leadSponsorBrandId: string | null;
  participatingBrands: Prisma.InputJsonValue;
} {
  const role = input.role ?? "supporting";
  const now = new Date().toISOString();
  const brands = parseParticipatingBrands(input.participatingBrands);

  const existingIdx = brands.findIndex((p) => p.brandCompanyId === input.companyId);
  if (existingIdx >= 0) {
    brands[existingIdx] = {
      ...brands[existingIdx],
      name: input.displayName,
      brandUserId: input.brandUserId,
      claimedAt: brands[existingIdx].claimedAt ?? now,
    };
  } else {
    brands.push({
      name: input.displayName,
      brandCompanyId: input.companyId,
      role,
      claimedAt: now,
      brandUserId: input.brandUserId,
    });
  }

  let leadSponsorName = input.leadSponsorName;
  let leadSponsorBrandId = input.leadSponsorBrandId;

  if (role === "lead" || !leadSponsorName?.trim()) {
    leadSponsorName = input.displayName;
    leadSponsorBrandId = input.companyId;
  }

  return {
    leadSponsorName,
    leadSponsorBrandId,
    participatingBrands: brands as unknown as Prisma.InputJsonValue,
  };
}

export function claimClubOnActivation(input: {
  coordinatorName: string | null;
  coordinatorRunClubId: string | null;
  participatingClubs: unknown;
  runClubId: string;
  clubName: string;
  athleteId: string;
}): {
  coordinatorName: string | null;
  coordinatorRunClubId: string | null;
  participatingClubs: Prisma.InputJsonValue;
} {
  const now = new Date().toISOString();
  const clubs = parseParticipatingClubs(input.participatingClubs);

  const existingIdx = clubs.findIndex((p) => p.runClubId === input.runClubId);
  if (existingIdx >= 0) {
    clubs[existingIdx] = {
      ...clubs[existingIdx],
      name: input.clubName,
      athleteId: input.athleteId,
      claimedAt: clubs[existingIdx].claimedAt ?? now,
    };
  } else {
    clubs.push({
      name: input.clubName,
      runClubId: input.runClubId,
      athleteId: input.athleteId,
      claimedAt: now,
    });
  }

  let coordinatorName = input.coordinatorName;
  let coordinatorRunClubId = input.coordinatorRunClubId;

  if (!coordinatorName?.trim()) {
    coordinatorName = input.clubName;
    coordinatorRunClubId = input.runClubId;
  }

  return {
    coordinatorName,
    coordinatorRunClubId,
    participatingClubs: clubs as unknown as Prisma.InputJsonValue,
  };
}