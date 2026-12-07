export type PublicOpportunity = {
  id: string;
  slug: string;
  name: string;
  description: string;
  proposedDay: string | null;
  city: string | null;
  state: string | null;
  regionSlug?: string | null;
  status: string;
};

export type ClubActivationCard = {
  id: string;
  origin: "CLAIMED" | "CREATED";
  slug: string;
  name: string;
  description: string | null;
  proposedDay: string | null;
  city: string | null;
  state: string | null;
  shareUrl: string;
};

export function placeDayLabel(row: {
  city?: string | null;
  state?: string | null;
  proposedDay?: string | null;
}): string {
  const place = [row.city, row.state].filter(Boolean).join(", ") || "Location TBD";
  return `${place} · ${row.proposedDay || "Date TBD"}`;
}
