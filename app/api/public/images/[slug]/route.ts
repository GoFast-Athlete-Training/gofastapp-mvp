export const dynamic = "force-dynamic";

import { getPublicImageBySlug } from "@/lib/gofast-public-images/search";
import { parseGofastImageSize } from "@/lib/gofast-public-images/image-sizes";
import { fetchAndMaybeResizePublicImage } from "@/lib/gofast-public-images/render-image";
import { NextRequest, NextResponse } from "next/server";

/** GET /api/public/images/[slug] — stream library image, optional ?size= */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const row = await getPublicImageBySlug(slug);
  if (!row?.url) {
    return new NextResponse("Not found", { status: 404 });
  }

  const size = parseGofastImageSize(request.nextUrl.searchParams.get("size"));

  try {
    const { body, contentType } = await fetchAndMaybeResizePublicImage({
      sourceUrl: row.url,
      contentType: row.contentType,
      size,
      focusX: row.focusX,
      focusY: row.focusY,
    });

    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return new NextResponse("Failed to load image", { status: 502 });
  }
}