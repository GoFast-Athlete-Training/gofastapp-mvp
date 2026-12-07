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

export { activationShareUrl } from "@/lib/activations/share-url";

function resolveProdPublicUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    process.env.GOFAST_APP_URL?.replace(/\/$/, "") ||
    "https://pr.gofastcrushgoals.com"
  );
}

export async function fetchPublicOpportunities(): Promise<PublicOpportunity[]> {
  const res = await fetch(`${resolveProdPublicUrl()}/api/public/activation-opportunities`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const json = (await res.json()) as { opportunities?: PublicOpportunity[] };
  return json.opportunities ?? [];
}

export async function fetchPublicOpportunityBySlug(slug: string): Promise<PublicOpportunity | null> {
  const res = await fetch(
    `${resolveProdPublicUrl()}/api/public/activations/${encodeURIComponent(slug.trim())}`,
    { headers: { Accept: "application/json" }, cache: "no-store" },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    kind?: string;
    opportunity?: PublicOpportunity;
    activation?: PublicOpportunity;
  };
  if (json.kind === "activation" || json.kind === "opportunity") {
    return json.activation ?? json.opportunity ?? null;
  }
  return null;
}

