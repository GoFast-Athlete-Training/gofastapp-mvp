import { prisma } from "@/lib/prisma";

export async function prodColumnExists(table: string, column: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = ${table}
        AND column_name = ${column}
    ) AS exists
  `;
  return Boolean(rows[0]?.exists);
}

export async function assertImageSotMigrationApplied(): Promise<boolean> {
  const libraryOk = await prodColumnExists("gofast_public_images", "slug");
  const registryOk = await prodColumnExists("gofast_logos", "ownerKind");
  return libraryOk && registryOk;
}