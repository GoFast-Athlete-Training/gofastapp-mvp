import { prisma } from '../lib/prisma';
import { upsertAthleteProductRole } from '../lib/athlete-product-roles';

/**
 * One-off: mirror legacy Athlete.isCoach → athlete_product_roles COACH.
 * Run: npx tsx scripts/backfill-coach-product-role.ts
 */
async function main() {
  const legacy = await prisma.athlete.findMany({
    where: { isCoach: true },
    select: { id: true, email: true },
  });

  console.log(`Found ${legacy.length} athletes with isCoach=true\n`);

  let upserted = 0;
  let skipped = 0;

  for (const row of legacy) {
    const existing = await prisma.athlete_product_roles.findUnique({
      where: { athleteId_role: { athleteId: row.id, role: 'COACH' } },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    await upsertAthleteProductRole(row.id, 'COACH');
    upserted += 1;
    console.log(`  COACH role → ${row.id}${row.email ? ` (${row.email})` : ''}`);
  }

  console.log(`\nDone. upserted=${upserted} already_had_role=${skipped}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });