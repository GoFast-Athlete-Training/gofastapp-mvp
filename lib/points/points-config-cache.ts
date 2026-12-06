import { internalApiHeaders } from "@/lib/internal-api-auth";
import { getAppManagementUrl } from "@/lib/points/app-management-url";
import {
  ATHLETE_POINTS_EVENT_FALLBACK,
  getEnvUsdCentsPerPoint,
} from "@/lib/athlete-points-config";

type CachedCompanyPoints = {
  fetchedAt: number;
  usdCentsPerPoint: number | null;
  bySlug: Map<string, { pointsAmount: number | null; pointsActive: boolean }>;
};

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, CachedCompanyPoints>();

type PointsConfigResponse = {
  success?: boolean;
  usdCentsPerPoint?: number | null;
  events?: Array<{
    slug: string;
    pointsAmount: number | null;
    pointsActive?: boolean;
    isActive?: boolean;
  }>;
};

async function fetchCompanyPointsConfig(companyId: string): Promise<CachedCompanyPoints> {
  const url = `${getAppManagementUrl()}/api/internal/product-events/points?companyId=${encodeURIComponent(companyId)}`;
  const response = await fetch(url, {
    headers: internalApiHeaders(),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`points config fetch failed: ${response.status}`);
  }

  const payload = (await response.json()) as PointsConfigResponse;
  const bySlug = new Map<string, { pointsAmount: number | null; pointsActive: boolean }>();

  for (const event of payload.events ?? []) {
    bySlug.set(event.slug, {
      pointsAmount: event.pointsAmount ?? null,
      pointsActive: event.pointsActive !== false,
    });
  }

  return {
    fetchedAt: Date.now(),
    usdCentsPerPoint: payload.usdCentsPerPoint ?? null,
    bySlug,
  };
}

async function getCachedCompanyPoints(companyId: string): Promise<CachedCompanyPoints | null> {
  const hit = cache.get(companyId);
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) {
    return hit;
  }
  try {
    const fresh = await fetchCompanyPointsConfig(companyId);
    cache.set(companyId, fresh);
    return fresh;
  } catch (err) {
    console.warn("[points-config-cache] fetch failed:", companyId, err);
    return hit ?? null;
  }
}

export async function resolvePointsAmountForEvent(
  companyId: string,
  eventSlug: string,
): Promise<number | null> {
  const config = await getCachedCompanyPoints(companyId);
  const row = config?.bySlug.get(eventSlug);
  if (row) {
    if (!row.pointsActive) return null;
    if (row.pointsAmount != null) return row.pointsAmount;
  }
  const fallback = ATHLETE_POINTS_EVENT_FALLBACK[eventSlug];
  return fallback ?? null;
}

export async function resolveUsdCentsPerPoint(companyId: string): Promise<number | null> {
  const config = await getCachedCompanyPoints(companyId);
  if (config?.usdCentsPerPoint != null) return config.usdCentsPerPoint;
  return getEnvUsdCentsPerPoint();
}

/** Test-only */
export function clearPointsConfigCacheForTests() {
  cache.clear();
}