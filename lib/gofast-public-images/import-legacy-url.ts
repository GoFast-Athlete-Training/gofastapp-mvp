import { put } from "@vercel/blob";
import type { GofastPublicImagePrimaryUse } from "@prisma/client";
import type { GofastPublicImageType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registerGofastPublicImageUpload } from "@/lib/gofast-public-images/register-upload";
import { publicImageContentUrl } from "@/lib/gofast-public-images/public-url";
import { assertSafePublicImageImportUrl } from "@/lib/gofast-public-images/safe-fetch-url";
import { isPublicImageLookupUrl } from "@/lib/gofast-public-images/public-url";

const MAX_BYTES = 5 * 1024 * 1024;

export function isMigratableHttpImageUrl(value: string | null | undefined): boolean {
  const u = value?.trim() || "";
  if (!/^https?:\/\//i.test(u)) return false;
  if (u.startsWith("blob:")) return false;
  if (isPublicImageLookupUrl(u)) return false;
  return true;
}

/** Idempotent by sourceUrl (original http url). */
export async function importLegacyUrlToLibrary(input: {
  title: string;
  sourceUrl: string;
  primaryUse?: GofastPublicImagePrimaryUse | null;
  imageType?: GofastPublicImageType | null;
  dryRun?: boolean;
}): Promise<{ action: "skip" | "dry-run" | "imported"; photoUrl: string | null; reason?: string }> {
  const sourceUrl = input.sourceUrl.trim();
  if (!isMigratableHttpImageUrl(sourceUrl)) {
    return { action: "skip", photoUrl: null, reason: "not-http-or-already-lookup" };
  }

  const existingBySource = await prisma.gofast_public_images.findFirst({
    where: { sourceUrl },
    select: { slug: true },
  });
  if (existingBySource) {
    return {
      action: "skip",
      photoUrl: publicImageContentUrl(existingBySource.slug),
      reason: "sourceUrl-exists",
    };
  }

  const existingByUrl = await prisma.gofast_public_images.findUnique({
    where: { url: sourceUrl },
    select: { slug: true },
  });
  if (existingByUrl) {
    return {
      action: "skip",
      photoUrl: publicImageContentUrl(existingByUrl.slug),
      reason: "blob-url-exists",
    };
  }

  if (input.dryRun) {
    return { action: "dry-run", photoUrl: null };
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("BLOB_READ_WRITE_TOKEN not configured");

  let parsed: URL;
  try {
    parsed = await assertSafePublicImageImportUrl(sourceUrl);
  } catch (err) {
    return {
      action: "skip",
      photoUrl: null,
      reason: err instanceof Error ? err.message : "unsafe-url",
    };
  }

  const upstream = await fetch(parsed.toString(), {
    cache: "no-store",
    headers: { "User-Agent": "GoFast-Library-Migration/1.0" },
  });
  if (!upstream.ok) {
    return { action: "skip", photoUrl: null, reason: `fetch-${upstream.status}` };
  }

  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) {
    return { action: "skip", photoUrl: null, reason: "not-image" };
  }

  const bytes = Buffer.from(await upstream.arrayBuffer());
  if (bytes.length > MAX_BYTES) {
    return { action: "skip", photoUrl: null, reason: "too-large" };
  }

  const pathname = `public-images/migration/${Date.now()}-${parsed.pathname.split("/").pop() || "img"}`;
  const blob = await put(pathname, bytes, {
    access: "public",
    contentType,
    addRandomSuffix: true,
    token,
  });

  const registered = await registerGofastPublicImageUpload({
    title: input.title,
    url: blob.url,
    sourceUrl,
    blobPathname: blob.pathname,
    contentType,
    sizeBytes: bytes.length,
    primaryUse: input.primaryUse ?? null,
    imageType: input.imageType ?? null,
    uploadedByStaffId: "migration-script",
  });

  return { action: "imported", photoUrl: registered.photoUrl };
}