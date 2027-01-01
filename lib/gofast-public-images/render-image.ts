import { resizeSpecForSize, type GofastImageSizeName } from "@/lib/gofast-public-images/image-sizes";

export async function fetchAndMaybeResizePublicImage(params: {
  sourceUrl: string;
  contentType: string | null;
  size: GofastImageSizeName | null;
  focusX: number | null;
  focusY: number | null;
}): Promise<{ body: Buffer; contentType: string }> {
  const upstream = await fetch(params.sourceUrl, { cache: "no-store" });
  if (!upstream.ok) {
    throw new Error(`Failed to load image (${upstream.status})`);
  }
  const arrayBuffer = await upstream.arrayBuffer();
  const input = Buffer.from(arrayBuffer);
  const upstreamType = upstream.headers.get("content-type") || params.contentType || "image/jpeg";

  if (!params.size) {
    return { body: input, contentType: upstreamType };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let sharp: any = null;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    return { body: input, contentType: upstreamType };
  }

  const spec = resizeSpecForSize(params.size);
  const fx =
    typeof params.focusX === "number" && Number.isFinite(params.focusX)
      ? Math.min(1, Math.max(0, params.focusX))
      : 0.5;
  const fy =
    typeof params.focusY === "number" && Number.isFinite(params.focusY)
      ? Math.min(1, Math.max(0, params.focusY))
      : 0.5;

  let pipeline = sharp(input);
  if (spec.fit === "cover") {
    pipeline = pipeline.resize(spec.width, spec.height, {
      fit: "cover",
      position: { left: fx, top: fy },
    });
  } else {
    pipeline = pipeline.resize(spec.width, spec.height, {
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  const out = (await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer()) as Buffer;
  return { body: out, contentType: "image/jpeg" };
}