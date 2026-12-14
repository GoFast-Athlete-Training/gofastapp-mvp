import { alignAthleteGoalSnap } from '@/lib/align-athlete-goal-snap';
import { prisma } from '@/lib/prisma';

const imprintSelect = {
  id: true,
  name: true,
  raceDate: true,
  raceDay: true,
  city: true,
  state: true,
  slug: true,
  logoUrl: true,
  distanceMeters: true,
  distanceLabel: true,
} as const;

export async function imprintRecruitmentAthleteRace(input: {
  athleteId: string;
  raceRegistryId?: string;
  raceSlug?: string;
  goalName?: string;
  goalDistance?: string;
  goalTime?: string;
  isPrimaryRace?: boolean;
}): Promise<{ race: Awaited<ReturnType<typeof prisma.athlete_races.upsert>> } | { error: string; status: number }> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: input.athleteId },
    select: { id: true },
  });
  if (!athlete) {
    return { error: 'Athlete not found', status: 404 };
  }

  const id = input.raceRegistryId?.trim();
  const slug = input.raceSlug?.trim();
  if (!id && !slug) {
    return { error: 'raceRegistryId or raceSlug required', status: 400 };
  }

  const snap = id
    ? await prisma.race_registry.findUnique({ where: { id }, select: imprintSelect })
    : await prisma.race_registry.findFirst({
        where: { slug: { equals: slug!, mode: 'insensitive' } },
        select: imprintSelect,
      });

  if (!snap) {
    return { error: 'Race not found', status: 404 };
  }

  const raceDate = snap.raceDate;
  if (!raceDate || Number.isNaN(raceDate.getTime())) {
    return { error: 'Invalid raceDate from registry', status: 502 };
  }

  if (input.isPrimaryRace) {
    await prisma.athlete_races.updateMany({
      where: { athleteId: athlete.id },
      data: { isPrimaryRace: false },
    });
  }

  const race = await prisma.athlete_races.upsert({
    where: {
      athleteId_raceRegistryId: {
        athleteId: athlete.id,
        raceRegistryId: snap.id,
      },
    },
    create: {
      athleteId: athlete.id,
      raceRegistryId: snap.id,
      name: snap.name,
      raceDate,
      raceDay: snap.raceDay,
      distanceMeters: snap.distanceMeters,
      distanceLabel: snap.distanceLabel,
      city: snap.city,
      state: snap.state,
      slug: snap.slug,
      logoUrl: snap.logoUrl,
      goalName: input.goalName,
      goalDistance: input.goalDistance,
      goalTime: input.goalTime,
      isPrimaryRace: input.isPrimaryRace ?? false,
    },
    update: {
      name: snap.name,
      raceDate,
      raceDay: snap.raceDay,
      distanceMeters: snap.distanceMeters,
      distanceLabel: snap.distanceLabel,
      city: snap.city,
      state: snap.state,
      slug: snap.slug,
      logoUrl: snap.logoUrl,
      ...(input.goalName !== undefined ? { goalName: input.goalName } : {}),
      ...(input.goalDistance !== undefined ? { goalDistance: input.goalDistance } : {}),
      ...(input.goalTime !== undefined ? { goalTime: input.goalTime } : {}),
      ...(input.isPrimaryRace !== undefined ? { isPrimaryRace: input.isPrimaryRace } : {}),
    },
  });

  if (input.isPrimaryRace) {
    await alignAthleteGoalSnap(athlete.id);
  }

  return { race };
}