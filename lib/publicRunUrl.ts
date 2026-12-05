import { getPublicRunDetailPageUrl } from "@/lib/public-run-detail-url";

/** Public run page on gofast-contentpublic (typed detail path). */
export function getPublicRunContentUrl(options: {
  runId: string;
  slug?: string | null;
  citySlug?: string | null;
  cityRunType?: string | null;
  runClub?: { slug: string } | null;
}): string {
  return getPublicRunDetailPageUrl({
    id: options.runId,
    slug: options.slug,
    cityRunType: options.cityRunType,
    runClub: options.runClub,
  });
}