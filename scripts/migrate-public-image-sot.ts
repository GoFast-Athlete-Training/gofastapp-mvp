/**
 * Phase 2 — backfill Prod image library + logo registry from live pointer URLs.
 *
 * Default: dry run (counts only). Pass --apply to write.
 *
 *   node scripts/with-env-local.mjs npx tsx scripts/migrate-public-image-sot.ts
 *   node scripts/with-env-local.mjs npx tsx scripts/migrate-public-image-sot.ts --apply
 */
import { prisma } from "../lib/prisma";
import {
  assertImageSotMigrationApplied,
  prodColumnExists,
} from "../lib/migration-schema-guard";
import {
  importLegacyUrlToLibrary,
  isMigratableHttpImageUrl,
} from "../lib/gofast-public-images/import-legacy-url";
import { adoptOwnerLogo } from "../lib/gofast-logos/registry";
import { ownerLogoContentUrl, isOwnerLogoLookupUrl } from "../lib/gofast-logos/public-url";
import { publicImageContentUrl, isPublicImageLookupUrl } from "../lib/gofast-public-images/public-url";

const apply = process.argv.includes("--apply");
const dryRun = !apply;

type Stat = { scanned: number; wouldImport: number; imported: number; skipped: number; broken: string[] };

function freshStat(): Stat {
  return { scanned: 0, wouldImport: 0, imported: 0, skipped: 0, broken: [] };
}

async function migrateActivations(stat: Stat) {
  const rows = await prisma.runhuddle_activations.findMany({
    where: { posterUrl: { not: null } },
    select: { id: true, name: true, slug: true, posterUrl: true },
  });
  for (const row of rows) {
    const url = row.posterUrl?.trim() || "";
    if (!isMigratableHttpImageUrl(url)) continue;
    stat.scanned += 1;
    const result = await importLegacyUrlToLibrary({
      title: row.name?.trim() || row.slug,
      sourceUrl: url,
      primaryUse: "activation",
      dryRun,
    });
    if (result.action === "dry-run") stat.wouldImport += 1;
    else if (result.action === "imported" && result.photoUrl) {
      stat.imported += 1;
      if (!dryRun) {
        await prisma.runhuddle_activations.update({
          where: { id: row.id },
          data: { posterUrl: result.photoUrl },
        });
      }
    } else {
      stat.skipped += 1;
      if (result.reason?.startsWith("fetch")) stat.broken.push(`activation:${row.slug}`);
    }
  }
}

async function migrateProductTable(
  stat: Stat,
  label: string,
  findMany: () => Promise<{ id: string; name: string; imageUrl: string | null }[]>,
) {
  const rows = await findMany();
  for (const row of rows) {
    const url = row.imageUrl?.trim() || "";
    if (!isMigratableHttpImageUrl(url)) continue;
    stat.scanned += 1;
    const result = await importLegacyUrlToLibrary({
      title: row.name?.trim() || `${label}-${row.id.slice(0, 8)}`,
      sourceUrl: url,
      primaryUse: "product",
      dryRun,
    });
    if (result.action === "dry-run") stat.wouldImport += 1;
    else if (result.action === "imported" && result.photoUrl) {
      stat.imported += 1;
    } else {
      stat.skipped += 1;
      if (result.reason?.startsWith("fetch")) stat.broken.push(`${label}:${row.id}`);
    }
  }
}

async function migrateBrandLogos(stat: Stat) {
  const brands = await prisma.brands.findMany({
    select: { id: true, slug: true, name: true, logoUrl: true },
  });
  for (const brand of brands) {
    const slug = brand.slug?.trim();
    const incoming = brand.logoUrl?.trim() || "";
    if (!slug) continue;
    if (isOwnerLogoLookupUrl("brand", incoming)) continue;
    if (!isMigratableHttpImageUrl(incoming)) continue;
    stat.scanned += 1;
    if (dryRun) {
      stat.wouldImport += 1;
      continue;
    }
    const lookup = await adoptOwnerLogo({
      ownerKind: "brand",
      ownerId: brand.id,
      slug,
      incomingUrl: incoming,
    });
    if (lookup) {
      stat.imported += 1;
      await prisma.brands.update({
        where: { id: brand.id },
        data: { logoUrl: lookup },
      });
    } else stat.skipped += 1;
  }
}

async function migrateCharityLogos(stat: Stat) {
  const rows = await prisma.charities.findMany({
    select: { id: true, name: true, charityLogo: true },
  });
  for (const row of rows) {
    const incoming = row.charityLogo?.trim() || "";
    const slug = row.id;
    if (isOwnerLogoLookupUrl("charity", incoming)) continue;
    if (!isMigratableHttpImageUrl(incoming)) continue;
    stat.scanned += 1;
    if (dryRun) {
      stat.wouldImport += 1;
      continue;
    }
    const lookup = await adoptOwnerLogo({
      ownerKind: "charity",
      ownerId: row.id,
      slug,
      incomingUrl: incoming,
    });
    if (lookup) {
      stat.imported += 1;
      await prisma.charities.update({
        where: { id: row.id },
        data: { charityLogo: lookup },
      });
    } else stat.skipped += 1;
  }
}

async function migrateRaceLogosFromRegistry(stat: Stat) {
  const races = await prisma.race_registry.findMany({
    select: { id: true, slug: true, name: true, logoUrl: true },
  });
  for (const race of races) {
    const slug = race.slug?.trim();
    const logo = race.logoUrl?.trim() || "";
    if (!slug || !logo) continue;
    if (isOwnerLogoLookupUrl("race", logo)) continue;
    if (!isMigratableHttpImageUrl(logo)) continue;
    stat.scanned += 1;
    if (dryRun) {
      stat.wouldImport += 1;
      continue;
    }
    const lookup = await adoptOwnerLogo({
      ownerKind: "race",
      ownerId: race.id,
      slug,
      incomingUrl: logo,
    });
    if (lookup) {
      stat.imported += 1;
      await prisma.race_registry.update({
        where: { id: race.id },
        data: { logoUrl: lookup },
      });
    } else stat.skipped += 1;
  }
}

async function migrateRaceDisplayFromRaceManage(stat: Stat) {
  const base =
    process.env.GOFAST_RACE_MANAGE_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_GOFAST_RACE_MANAGE_URL?.replace(/\/$/, "");
  if (!base) {
    console.log("[race-display] GOFAST_RACE_MANAGE_URL not set — skip RM hero backfill");
    return;
  }

  const hasImageUrlCol = await prodColumnExists("race_registry", "imageUrl");
  const races = await prisma.race_registry.findMany({
    where: { slug: { not: null } },
    select: hasImageUrlCol
      ? { id: true, slug: true, name: true, imageUrl: true }
      : { id: true, slug: true, name: true },
  });

  for (const race of races) {
    const slug = race.slug?.trim();
    if (!slug) continue;
    const existingImage =
      hasImageUrlCol && "imageUrl" in race
        ? (race.imageUrl as string | null | undefined)
        : null;
    if (isPublicImageLookupUrl(existingImage)) continue;

    let display: string | null = null;
    try {
      const res = await fetch(`${base}/api/race-public/by-slug/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      if (!res.ok) continue;
      const body = (await res.json()) as { success?: boolean; race?: { raceDisplayPhoto?: string | null } };
      display = body.race?.raceDisplayPhoto?.trim() || null;
    } catch {
      stat.broken.push(`race-fetch:${slug}`);
      continue;
    }

    if (!isMigratableHttpImageUrl(display)) continue;
    stat.scanned += 1;
    const result = await importLegacyUrlToLibrary({
      title: race.name?.trim() || slug,
      sourceUrl: display!,
      primaryUse: "race",
      dryRun,
    });
    if (result.action === "dry-run") stat.wouldImport += 1;
    else if (result.action === "imported" && result.photoUrl) {
      stat.imported += 1;
      if (!dryRun && hasImageUrlCol) {
        await prisma.race_registry.update({
          where: { id: race.id },
          data: { imageUrl: result.photoUrl },
        });
      }
    } else {
      stat.skipped += 1;
      if (result.reason?.startsWith("fetch")) stat.broken.push(`race-display:${slug}`);
    }
  }
}

async function main() {
  console.log(apply ? "APPLY mode" : "DRY RUN (pass --apply to write)");
  const ready = await assertImageSotMigrationApplied().catch(() => false);
  if (!ready) {
    console.error(
      "Image SOT Prisma migration not applied yet (missing gofast_logos or library slug). Run: prisma migrate deploy",
    );
    process.exit(1);
  }
  const activationStat = freshStat();
  const productStat = freshStat();
  const brandStat = freshStat();
  const charityStat = freshStat();
  const raceLogoStat = freshStat();
  const raceDisplayStat = freshStat();

  await migrateActivations(activationStat);
  await migrateProductTable(productStat, "shoe", () =>
    prisma.product_shoes.findMany({ select: { id: true, name: true, imageUrl: true } }),
  );
  await migrateBrandLogos(brandStat);
  await migrateCharityLogos(charityStat);
  await migrateRaceLogosFromRegistry(raceLogoStat);
  await migrateRaceDisplayFromRaceManage(raceDisplayStat);

  const report = {
    activations: activationStat,
    products: productStat,
    brandLogos: brandStat,
    charityLogos: charityStat,
    raceLogos: raceLogoStat,
    raceDisplayPhotos: raceDisplayStat,
  };
  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });