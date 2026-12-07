import type { PublicOpportunity } from "@/lib/activations/types";

export type { PublicOpportunity };

export function resolveBrandEngageUrl(): string {
  return (
    process.env.GOFAST_BRAND_APP_URL?.replace(/\/$/, "") ||
    process.env.GOFAST_ADVERTISER_APP_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_GOFAST_BRAND_APP_URL?.replace(/\/$/, "") ||
    "https://brandplacement.gofastcrushgoals.com"
  );
}

export function activationShareUrl(slug: string): string {
  const content =
    process.env.NEXT_PUBLIC_CONTENT_PUBLIC_URL?.replace(/\/$/, "") ||
    process.env.GOFAST_CONTENT_PUBLIC_URL?.replace(/\/$/, "");
  const path = `/activation/${encodeURIComponent(slug.trim())}`;
  if (content) return `${content}${path}`;
  return path;
}

export async function fetchPublicOpportunities(): Promise<PublicOpportunity[]> {
  const res = await fetch(`${resolveBrandEngageUrl()}/api/public/activation-opportunities`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const json = (await res.json()) as { opportunities?: PublicOpportunity[] };
  return json.opportunities ?? [];
}

export async function fetchPublicOpportunityBySlug(slug: string): Promise<PublicOpportunity | null> {
  const res = await fetch(
    `${resolveBrandEngageUrl()}/api/public/activations/${encodeURIComponent(slug.trim())}`,
    { headers: { Accept: "application/json" }, cache: "no-store" },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    kind?: string;
    opportunity?: PublicOpportunity;
  };
  if (json.kind === "opportunity" && json.opportunity) return json.opportunity;
  return null;
}

