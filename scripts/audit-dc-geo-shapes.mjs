/**
 * Read-only audit: legacy Washington / DC shapes before Pass C backfill.
 * Run: node scripts/audit-dc-geo-shapes.mjs (requires DATABASE_URL)
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function count(label, sql) {
  const rows = await prisma.$queryRawUnsafe(sql);
  const n = Number(rows[0]?.count ?? 0);
  console.log(`${label}: ${n}`);
}

async function main() {
  await count(
    "city_runs — city contains Washington DC composite",
    `SELECT COUNT(*)::int AS count FROM city_runs WHERE city ILIKE '%washington dc%' OR city ILIKE 'Washington, DC'`,
  );
  await count(
    "city_runs — city Washington with null state",
    `SELECT COUNT(*)::int AS count FROM city_runs WHERE TRIM(city) ILIKE 'washington' AND (state IS NULL OR TRIM(state) = '')`,
  );
  await count(
    "city_runs — canon city DC + null state",
    `SELECT COUNT(*)::int AS count FROM city_runs WHERE UPPER(TRIM(city)) = 'DC' AND (state IS NULL OR TRIM(state) = '')`,
  );
  await count(
    "city_runs — legacy Washington + DC state (wrong)",
    `SELECT COUNT(*)::int AS count FROM city_runs WHERE TRIM(city) ILIKE 'washington' AND UPPER(TRIM(state)) = 'DC'`,
  );
  await count(
    "runhuddle_activations — legacy Washington DC city",
    `SELECT COUNT(*)::int AS count FROM runhuddle_activations WHERE city ILIKE '%washington dc%'`,
  );
  await count(
    "runhuddle_activations — canon city DC + null state",
    `SELECT COUNT(*)::int AS count FROM runhuddle_activations WHERE UPPER(TRIM(city)) = 'DC' AND (state IS NULL OR TRIM(state) = '')`,
  );
  await count(
    "race_registry — legacy Washington DC city",
    `SELECT COUNT(*)::int AS count FROM race_registry WHERE city ILIKE '%washington dc%'`,
  );
  console.log(
    "\nProposed backfill (review before apply):\n" +
      "UPDATE city_runs SET city = 'DC', state = NULL WHERE ... legacy predicates ...;",
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());