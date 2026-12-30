import type {
  RunHuddleAuthorshipBoundary,
  RunHuddleAuthorType,
  RunHuddleLifecycle,
  RunHuddleVisibility,
} from "@prisma/client";

const VISIBILITY = new Set<string>(["draft", "published"]);
const LIFECYCLE = new Set<string>([
  "draft",
  "stakeholdershare",
  "committed",
  "completed",
  "cancelled",
]);
const AUTHOR_TYPE = new Set<string>(["STAFF", "BRAND", "CLUB"]);
const AUTHORSHIP = new Set<string>(["staffgenerated", "usergenerated"]);

export function parseRunHuddleVisibility(raw: unknown): RunHuddleVisibility | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return VISIBILITY.has(v) ? (v as RunHuddleVisibility) : null;
}

export function parseRunHuddleLifecycle(raw: unknown): RunHuddleLifecycle | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return LIFECYCLE.has(v) ? (v as RunHuddleLifecycle) : null;
}

export function parseRunHuddleAuthorType(raw: unknown): RunHuddleAuthorType | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toUpperCase();
  return AUTHOR_TYPE.has(v) ? (v as RunHuddleAuthorType) : null;
}

export function parseAuthorshipBoundary(raw: unknown): RunHuddleAuthorshipBoundary | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return AUTHORSHIP.has(v) ? (v as RunHuddleAuthorshipBoundary) : null;
}

/** Brand browse + join: staff-pushed activations open for brand choice. */
export const BRAND_CHOOSE_LIFECYCLES: RunHuddleLifecycle[] = [
  "draft",
  "stakeholdershare",
  "committed",
  "completed",
];

export function staffDefaultAuthorship(staffId: string | null) {
  return {
    authorType: "STAFF" as const,
    authorId: staffId,
    authorshipBoundary: "staffgenerated" as const,
  };
}

export function brandCreatedAuthorship(companyId: string) {
  return {
    authorType: "BRAND" as const,
    authorId: companyId,
    authorshipBoundary: "usergenerated" as const,
  };
}

export function clubCreatedAuthorship(runClubId: string) {
  return {
    authorType: "CLUB" as const,
    authorId: runClubId,
    authorshipBoundary: "usergenerated" as const,
  };
}